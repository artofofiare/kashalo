import { useRef, useState } from 'react'
import { Bot, Cpu, Laptop, Sparkles, Download, Upload, RotateCcw, Trash2, ShieldCheck, RefreshCw } from 'lucide-react'
import { ago } from '../lib/rates'
import { useStore } from '../lib/store'
import { useAISettings, ANTHROPIC_MODELS, HF_SUGGESTED, type ProviderId } from '../ai/settings'
import { useChat } from '../ai/chat'
import { CURRENCIES, DISPLAY_CURRENCIES, rateBetween } from '../lib/format'
import { FieldRow } from '../components/forms'
import { PageHeader } from '../components/PageHeader'
import { Field, Seg } from '../components/ui'

const PROVIDERS: { id: ProviderId; title: string; body: string; icon: typeof Bot }[] = [
  { id: 'local', title: 'Kash Local', body: 'Built-in and offline. Understands short commands. No key needed.', icon: Laptop },
  { id: 'anthropic', title: 'Claude', body: 'Anthropic’s models. Best at reasoning over your numbers and running tasks.', icon: Sparkles },
  { id: 'huggingface', title: 'Hugging Face', body: 'Open-source models (Llama, Qwen, DeepSeek) through Hugging Face Inference Providers.', icon: Bot },
  { id: 'openai-compatible', title: 'Local model', body: 'Any OpenAI-compatible server on your machine, such as Ollama or LM Studio. Fully private.', icon: Cpu },
]

export function Settings() {
  const s = useStore()
  const ai = useAISettings()
  const [refreshing, setRefreshing] = useState(false)
  const send = useChat((c) => c.send)
  const fileRef = useRef<HTMLInputElement>(null)
  const [showKey, setShowKey] = useState(false)

  return (
    <>
      <PageHeader title="Settings" sub="Your assistant, preferences and data." />

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Assistant</h2>
          <span className="hint">Pick the model Kash runs on. Switch any time.</span>
        </div>
        <div className="grid g-2" style={{ gap: 10 }}>
          {PROVIDERS.map((p) => (
            <button key={p.id} className={`provider-card ${ai.provider === p.id ? 'on' : ''}`} onClick={() => ai.set({ provider: p.id })}>
              <p.icon size={20} color={ai.provider === p.id ? 'var(--accent)' : 'var(--ink-3)'} />
              <div>
                <div className="t">{p.title}</div>
                <div className="small muted">{p.body}</div>
              </div>
            </button>
          ))}
        </div>

        <div style={{ marginTop: 18 }} className="stack">
          {ai.provider === 'anthropic' && (
            <div className="grid g-2" style={{ gap: 12 }}>
              <Field label="Anthropic API key" help="Create one at console.anthropic.com → API keys.">
                <div className="row" style={{ gap: 6 }}>
                  <input className="input" type={showKey ? 'text' : 'password'} value={ai.anthropicKey} onChange={(e) => ai.set({ anthropicKey: e.target.value.trim() })} placeholder="sk-ant-…" autoComplete="off" />
                  <button className="btn sm ghost" onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide' : 'Show'}</button>
                </div>
              </Field>
              <Field label="Model">
                <select className="select" value={ai.anthropicModel} onChange={(e) => ai.set({ anthropicModel: e.target.value })}>
                  {ANTHROPIC_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.note}</option>)}
                </select>
              </Field>
            </div>
          )}
          {ai.provider === 'huggingface' && (
            <div className="grid g-2" style={{ gap: 12 }}>
              <Field label="Hugging Face access token" help="huggingface.co → Settings → Access Tokens. Needs “Make calls to Inference Providers”.">
                <input className="input" type="password" value={ai.hfToken} onChange={(e) => ai.set({ hfToken: e.target.value.trim() })} placeholder="hf_…" autoComplete="off" />
              </Field>
              <Field label="Model" help="Any chat model on the Hub served by an inference provider. Tool use works best with larger instruct models.">
                <input className="input" list="hf-models" value={ai.hfModel} onChange={(e) => ai.set({ hfModel: e.target.value.trim() })} />
                <datalist id="hf-models">{HF_SUGGESTED.map((m) => <option key={m} value={m} />)}</datalist>
              </Field>
            </div>
          )}
          {ai.provider === 'openai-compatible' && (
            <div className="grid g-3" style={{ gap: 12 }}>
              <Field label="Server URL" help="Ollama: http://localhost:11434/v1 · LM Studio: http://localhost:1234/v1">
                <input className="input" value={ai.compatBaseUrl} onChange={(e) => ai.set({ compatBaseUrl: e.target.value.trim() })} />
              </Field>
              <Field label="Model" help="e.g. llama3.1, qwen2.5, mistral-nemo">
                <input className="input" value={ai.compatModel} onChange={(e) => ai.set({ compatModel: e.target.value.trim() })} />
              </Field>
              <Field label="API key (optional)">
                <input className="input" type="password" value={ai.compatKey} onChange={(e) => ai.set({ compatKey: e.target.value.trim() })} />
              </Field>
            </div>
          )}
          <div className="row">
            <ShieldCheck size={15} color="var(--good)" />
            <span className="small muted">Keys are stored only in this browser, never in the code or on a Kashalo server. Kash only sees what it needs from your ledger when you ask it something.</span>
            <span className="spacer" />
            <button className="btn sm" onClick={() => send('Hi Kash, are you connected? Give me a one-line summary of my balances.')}>Test it</button>
          </div>
        </div>
      </section>

      <div className="grid g-2 section-gap">
        <section className="card stack">
          <h2 className="card-title">Preferences</h2>
          <FieldRow>
            <Field label="Main currency" help="What your amounts are recorded in.">
              <select className="select" value={s.currency} onChange={(e) => s.setCurrency(e.target.value)}>
                {Object.entries(CURRENCIES).map(([k, v]) => <option key={k} value={k}>{v.symbol} {k} · {v.label}</option>)}
              </select>
            </Field>
            <Field label="Show amounts in" help="Converted for display only.">
              <select className="select" value={s.displayCurrency || s.currency} onChange={(e) => s.setDisplayCurrency(e.target.value)}>
                {[...new Set([s.currency, ...DISPLAY_CURRENCIES.map((c) => c.code)])].map((k) => <option key={k} value={k}>{DISPLAY_CURRENCIES.find((c) => c.code === k)?.flag ?? CURRENCIES[k]?.symbol} {k}</option>)}
              </select>
            </Field>
          </FieldRow>
          <Field
            label="Rates"
            help={s.ratesLive
              ? `Live rates, updated ${ago(s.ratesUpdatedAt)}. Amounts typed in another currency (₦50k, £20, 15 euros) are converted with these.`
              : 'Set by you. Live updates are off until you turn them back on.'}
          >
            <div className="rates-head">
              <label className="switch-row">
                <input type="checkbox" checked={s.ratesLive} onChange={(e) => s.setRatesLive(e.target.checked)} />
                <span>Keep rates live</span>
              </label>
              <span className="spacer" />
              <button
                type="button"
                className="btn sm ghost"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true)
                  const r = await s.refreshRates(true)
                  setRefreshing(false)
                  s.notify(r === 'updated' ? 'Rates updated' : 'Couldn’t reach the rates service. Using the last rates.')
                }}
              >
                <RefreshCw size={13} className={refreshing ? 'spin' : undefined} /> {refreshing ? 'Updating…' : 'Update now'}
              </button>
            </div>
            <div className="rates">
              {DISPLAY_CURRENCIES.filter((c) => c.code !== s.currency).map((c) => {
                const v = +rateBetween(s.rates, s.currency, c.code).toPrecision(6)
                return (
                  <label key={c.code + s.currency + v} className="rate-row">
                    <span className="faint">1 {s.currency} =</span>
                    <input className="input sm num" inputMode="decimal" defaultValue={v} onBlur={(e) => { const n = Number(e.target.value.replace(/,/g, '')); if (n > 0 && Math.abs(n - v) > 1e-9) s.setRate(c.code, n) }} aria-label={`${c.code} per 1 ${s.currency}`} />
                    <span>{c.flag} {c.code}</span>
                  </label>
                )
              })}
            </div>
          </Field>
          <Field label="Income plan" help={s.plan ? s.plan.buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ') : 'How each income is split between your buckets.'}>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" onClick={() => s.setPlanSetup(s.plan ? 'build' : 'choose')}>{s.plan ? `Edit ${s.plan.name}` : 'Choose your plan'}</button>
              {s.plan && <button className="btn sm ghost" onClick={() => s.setPlanSetup('choose')}>Switch plan</button>}
            </div>
          </Field>
          <Field label="Appearance">
            <Seg value={s.theme} onChange={s.setTheme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          </Field>
        </section>

        <section className="card stack">
          <h2 className="card-title">Your data</h2>
          <div className="small muted">Everything is saved on this device. Back it up or move it to another machine with an export.</div>
          <div className="row wrap">
            <button
              className="btn sm"
              onClick={() => {
                const { accounts, transactions, loans, settlements, note } = useStore.getState()
                const blob = new Blob([JSON.stringify({ app: 'kashalo', version: 1, exportedAt: new Date().toISOString(), accounts, transactions, loans, settlements, note }, null, 2)], { type: 'application/json' })
                const a = document.createElement('a')
                a.href = URL.createObjectURL(blob)
                a.download = `kashalo-backup-${new Date().toISOString().slice(0, 10)}.json`
                a.click()
              }}
            >
              <Download size={14} /> Export backup
            </button>
            <button className="btn sm" onClick={() => fileRef.current?.click()}><Upload size={14} /> Import backup</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                try {
                  const d = JSON.parse(await f.text())
                  if (d.app !== 'kashalo') throw new Error('Not a Kashalo backup')
                  s.replaceData({ accounts: d.accounts, transactions: d.transactions, loans: d.loans, settlements: d.settlements, note: d.note, statement: null })
                  s.notify('Backup restored', true)
                } catch (err) {
                  s.notify(err instanceof Error ? err.message : 'Could not read that file')
                }
                e.target.value = ''
              }}
            />
          </div>
          <div className="row wrap" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <button className="btn sm" onClick={() => { s.resetToSample(); s.notify('Sample data restored', true) }}><RotateCcw size={14} /> Reset to sample data</button>
            <button className="btn sm danger" onClick={() => { s.clearAll(); s.notify('Started fresh', true) }}><Trash2 size={14} /> Start fresh (empty)</button>
          </div>
        </section>
      </div>
    </>
  )
}
