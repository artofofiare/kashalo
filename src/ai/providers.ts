import type Anthropic from '@anthropic-ai/sdk'
import { TOOLS, runTool, type ToolOutcome } from './tools'
import { systemPrompt } from './prompt'
import { useAISettings, type AISettings } from './settings'
import { runLocalAgent } from './localAgent'

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface ActionRecord {
  tool: string
  summary: string
  mutated: boolean
  error?: string
}

export interface AgentResult {
  text: string
  actions: ActionRecord[]
  navigateTo?: string
}

export interface AgentHooks {
  onAction: (a: ActionRecord, outcome?: ToolOutcome) => void
  signal?: AbortSignal
}

const MAX_ROUNDS = 8

function exec(name: string, input: Record<string, unknown>, hooks: AgentHooks, actions: ActionRecord[]) {
  try {
    const out = runTool(name, input)
    const rec = { tool: name, summary: out.summary, mutated: out.mutated }
    actions.push(rec)
    hooks.onAction(rec, out)
    return { content: JSON.stringify(out.result), isError: false }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const rec = { tool: name, summary: `Couldn’t run ${name.replace(/_/g, ' ')}`, mutated: false, error: msg }
    actions.push(rec)
    hooks.onAction(rec)
    return { content: msg, isError: true }
  }
}

// ---------- Claude (Anthropic API) ----------

const SUPPORTS_FALLBACK = new Set(['claude-opus-5-5', 'claude-sonnet-5-5'])

async function runAnthropic(cfg: AISettings, history: ChatTurn[], hooks: AgentHooks): Promise<AgentResult> {
  if (!cfg.anthropicKey) throw new Error('Add your Anthropic API key in Settings → Assistant.')
  // The key stays in this browser. Kashalo has no server; requests go straight to Anthropic.
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey: cfg.anthropicKey, dangerouslyAllowBrowser: true })
  const tools: Anthropic.Beta.BetaTool[] = TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((h) => ({ role: h.role, content: h.text }))
  const actions: ActionRecord[] = []
  const fallback = SUPPORTS_FALLBACK.has(cfg.anthropicModel)

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await client.beta.messages.create(
      {
        model: cfg.anthropicModel,
        max_tokens: 8000,
        system: systemPrompt(),
        tools,
        messages,
        output_config: { effort: 'low' },
        ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal: hooks.signal },
    )
    if (res.stop_reason === 'refusal') {
      return { text: 'I can’t help with that one. Try asking another way.', actions }
    }
    messages.push({ role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] })
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
    if (res.stop_reason !== 'tool_use' || !uses.length) {
      const text = res.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim()
      return { text: text || 'Done.', actions }
    }
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map((u) => {
      const r = exec(u.name, (u.input ?? {}) as Record<string, unknown>, hooks, actions)
      return { type: 'tool_result', tool_use_id: u.id, content: r.content, is_error: r.isError }
    })
    messages.push({ role: 'user', content: results })
  }
  return { text: 'I stopped after several steps. Ask me to continue if you need more.', actions }
}

// ---------- OpenAI-compatible: Hugging Face router, Ollama, LM Studio ----------

interface OAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]
  tool_call_id?: string
}

async function runOpenAICompatible(baseUrl: string, model: string, key: string, history: ChatTurn[], hooks: AgentHooks): Promise<AgentResult> {
  const url = baseUrl.replace(/\/$/, '') + '/chat/completions'
  const messages: OAIMessage[] = [{ role: 'system', content: systemPrompt() }, ...history.map((h) => ({ role: h.role, content: h.text }))]
  const tools = TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
  const actions: ActionRecord[] = []
  let useTools = true

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await fetch(url, {
      method: 'POST',
      signal: hooks.signal,
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, messages, max_tokens: 2048, ...(useTools ? { tools, tool_choice: 'auto' } : {}) }),
    })
    if (!res.ok) {
      const body = await res.text()
      // Some open models don't support tool calling: retry once as plain chat.
      if (useTools && /tool|function/i.test(body) && res.status < 500) {
        useTools = false
        round--
        continue
      }
      throw new Error(`${res.status} ${res.statusText}: ${body.slice(0, 300)}`)
    }
    const data = await res.json()
    const msg: OAIMessage = data.choices?.[0]?.message ?? { role: 'assistant', content: '' }
    const calls = msg.tool_calls ?? []
    if (!calls.length) return { text: (msg.content ?? '').trim() || 'Done.', actions }
    messages.push({ role: 'assistant', content: msg.content ?? null, tool_calls: calls })
    for (const c of calls) {
      let args: Record<string, unknown> = {}
      try {
        args = c.function.arguments ? JSON.parse(c.function.arguments) : {}
      } catch {
        messages.push({ role: 'tool', tool_call_id: c.id, content: 'Arguments were not valid JSON.' })
        continue
      }
      const r = exec(c.function.name, args, hooks, actions)
      messages.push({ role: 'tool', tool_call_id: c.id, content: r.content })
    }
  }
  return { text: 'I stopped after several steps. Ask me to continue if you need more.', actions }
}

/** Hugging Face's router allows browser calls, but in dev we proxy through Vite to avoid CORS surprises. */
const HF_BASE = import.meta.env.DEV ? '/hf/v1' : 'https://router.huggingface.co/v1'

export async function runAgent(history: ChatTurn[], hooks: AgentHooks): Promise<AgentResult> {
  const cfg = useAISettings.getState()
  switch (cfg.provider) {
    case 'anthropic':
      return runAnthropic(cfg, history, hooks)
    case 'huggingface':
      if (!cfg.hfToken) throw new Error('Add your Hugging Face access token in Settings → Assistant.')
      return runOpenAICompatible(HF_BASE, cfg.hfModel, cfg.hfToken, history, hooks)
    case 'openai-compatible':
      return runOpenAICompatible(cfg.compatBaseUrl, cfg.compatModel, cfg.compatKey, history, hooks)
    default:
      return runLocalAgent(history[history.length - 1]?.text ?? '', hooks, exec)
  }
}
