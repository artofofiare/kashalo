import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ProviderId = 'local' | 'anthropic' | 'huggingface' | 'openai-compatible'

export interface AISettings {
  provider: ProviderId
  anthropicKey: string
  anthropicModel: string
  hfToken: string
  hfModel: string
  compatBaseUrl: string
  compatModel: string
  compatKey: string
  /** Let the assistant change data without asking first. Every change can still be undone. */
  autoApply: boolean
  set: (patch: Partial<Omit<AISettings, 'set'>>) => void
}

export const ANTHROPIC_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Most capable Opus' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Fast and capable' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Fastest, lowest cost' },
]

export const HF_SUGGESTED = ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct', 'deepseek-ai/DeepSeek-V3']

/**
 * Keys live only in this browser's local storage (never in the repo or a server we run).
 * When this becomes a Mac app, move them to the macOS Keychain.
 */
export const useAISettings = create<AISettings>()(
  persist(
    (set) => ({
      provider: 'local',
      anthropicKey: '',
      anthropicModel: 'claude-opus-5-5',
      hfToken: '',
      hfModel: HF_SUGGESTED[0],
      compatBaseUrl: 'http://localhost:11434/v1',
      compatModel: 'llama3.1',
      compatKey: '',
      autoApply: true,
      set: (patch) => set(patch),
    }),
    { name: 'kashalo:ai:v1', partialize: ({ set: _s, ...rest }) => rest },
  ),
)

export function providerLabel(s: Pick<AISettings, 'provider' | 'anthropicModel' | 'hfModel' | 'compatModel'>) {
  switch (s.provider) {
    case 'anthropic':
      return ANTHROPIC_MODELS.find((m) => m.id === s.anthropicModel)?.label ?? s.anthropicModel
    case 'huggingface':
      return s.hfModel.split('/').pop() ?? s.hfModel
    case 'openai-compatible':
      return s.compatModel
    default:
      return 'Kash Local'
  }
}
