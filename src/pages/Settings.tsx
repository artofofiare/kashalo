import { useState } from 'react'
import { Bot, Cpu, Laptop, Sparkles, RotateCcw, Trash2, ShieldCheck, RefreshCw, UserRound, SlidersHorizontal, Check, Gift } from 'lucide-react'
import { BackupGroup } from '../components/Backup'
import { ago } from '../lib/rates'
import { useStore } from '../lib/store'
import { auth, useAuth } from '../lib/auth'
import { useAISettings, ANTHROPIC_MODELS, HF_SUGGESTED, type ProviderId } from '../ai/settings'
import { useChat } from '../ai/chat'
import { CURRENCIES, DISPLAY_CURRENCIES, rateBetween } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { Seg } from '../components/ui'
import { SetGroup, SetRow, Switch } from '../components/SetRows'
import { initials } from '../components/Account'
import { InviteSheet } from '../components/Invite'

const PROVIDERS: { id: ProviderId; title: string; body: string; icon: typeof Bot }[] = [
  { id: 'local', title: 'Kash Local', body: 'Built-in and offline. Understands short commands. No key needed.', icon: Laptop },
  { id: 'anthropic', title: 'Claude', body: 'Anthropic’s models. Best at reasoning over your numbers and running tasks.', icon: Sparkles },
  { id: 'huggingface', title: 'Hugging Face', body: 'Open-source models (Llama, Qwen, DeepSeek) through Hugging Face Inference Providers.', icon: Bot },
  { id: 'openai-compatible', title: 'Local model', body: 'Any OpenAI-compatible server on your machine, such as Ollama or LM Studio. Fully private.', icon: Cpu },
]

const SECTIONS = [
  { id: 'account', label: 'Account', icon: UserRound },
  { id: 'assistant', label: 'Assistant', icon: Sparkles },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { id: 'backup', label: 'Backup and security', icon: ShieldCheck },
] as const
type Section = (typeof SECTIONS)[number]['id']

function AccountSection() {
  const s = useStore()
  const a = useAuth()
  const [inviting, setInviting] = useState(false)
  const p = s.profile
  const name = p ? `${p.firstName} ${p.lastName}`.trim() : a.session?.name || 'Guest'
  return (
    <>
      <SetGroup title="You">
        <SetRow
          icon={<span className="set-avatar">{p?.avatar ? <img src={p.avatar} alt="" /> : p ? initials(p) : <UserRound size={15} />}</span>}
          title={name}
          desc={p?.email || a.session?.email || 'No email yet'}
        >
          <button className="btn sm" onClick={() => s.setPage('profile')}>Edit profile</button>
        </SetRow>
        {a.session ? (
          <SetRow title="Signed in" desc={`As ${a.session.email}. Your data still lives on this device.`}>
            <button className="btn sm" onClick={async () => { await auth.logOut(); a.setSession(null); s.notify('Logged out. Your data stays on this device.') }}>Log out</button>
          </SetRow>
        ) : (
          <SetRow title="Save your data to an account" desc="You’re a guest. Everything is kept in this browser only.">
            <button className="btn sm ghost" onClick={() => a.open('login')}>Log in</button>
            <button className="btn sm primary" onClick={() => a.open('signup')}>Sign up</button>
          </SetRow>
        )}
      </SetGroup>
      <SetGroup title="Friends">
        <SetRow icon={<Gift size={16} />} title="Invite friends" desc="Share a link to Kashalo. They start with their own empty space.">
          <button className="btn sm" onClick={() => setInviting(true)}>Invite</button>
        </SetRow>
      </SetGroup>
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
    </>
  )
}

function AssistantSection() {
  const ai = useAISettings()
  const send = useChat((c) => c.send)
  const [showKey, setShowKey] = useState(false)
  return (
    <>
      <SetGroup title="Model">
        {PROVIDERS.map((p) => {
          const on = ai.provider === p.id
          return (
            <button key={p.id} type="button" className={`set-row set-pick ${on ? 'on' : ''}`} onClick={() => ai.set({ provider: p.id })} aria-pressed={on}>
              <span className="set-ic"><p.icon size={16} /></span>
              <div className="set-text">
                <div className="set-title">{p.title}</div>
                <div className="set-desc">{p.body}</div>
              </div>
              <span className="set-radio">{on && <Check size={12} strokeWidth={3} />}</span>
            </button>
          )
        })}
      </SetGroup>

      {ai.provider !== 'local' && (
        <SetGroup title="Connection">
          {ai.provider === 'anthropic' && (
            <>
              <SetRow title="API key" desc="console.anthropic.com → API keys">
                <input className="input set-input" type={showKey ? 'text' : 'password'} value={ai.anthropicKey} onChange={(e) => ai.set({ anthropicKey: e.target.value.trim() })} placeholder="sk-ant-…" autoComplete="off" aria-label="Anthropic API key" />
                <button className="btn sm ghost" onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide' : 'Show'}</button>
              </SetRow>
              <SetRow title="Model">
                <select className="select set-input" value={ai.anthropicModel} onChange={(e) => ai.set({ anthropicModel: e.target.value })} aria-label="Model">
                  {ANTHROPIC_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.note}</option>)}
                </select>
              </SetRow>
            </>
          )}
          {ai.provider === 'huggingface' && (
            <>
              <SetRow title="Access token" desc="huggingface.co → Settings → Access Tokens. Needs “Make calls to Inference Providers”.">
                <input className="input set-input" type="password" value={ai.hfToken} onChange={(e) => ai.set({ hfToken: e.target.value.trim() })} placeholder="hf_…" autoComplete="off" aria-label="Hugging Face token" />
              </SetRow>
              <SetRow title="Model" desc="Any chat model served by an inference provider. Larger instruct models use tools best.">
                <input className="input set-input" list="hf-models" value={ai.hfModel} onChange={(e) => ai.set({ hfModel: e.target.value.trim() })} aria-label="Model" />
                <datalist id="hf-models">{HF_SUGGESTED.map((m) => <option key={m} value={m} />)}</datalist>
              </SetRow>
            </>
          )}
          {ai.provider === 'openai-compatible' && (
            <>
              <SetRow title="Server URL" desc="Ollama: localhost:11434/v1 · LM Studio: localhost:1234/v1">
                <input className="input set-input" value={ai.compatBaseUrl} onChange={(e) => ai.set({ compatBaseUrl: e.target.value.trim() })} aria-label="Server URL" />
              </SetRow>
              <SetRow title="Model" desc="For example llama3.1, qwen2.5 or mistral-nemo">
                <input className="input set-input" value={ai.compatModel} onChange={(e) => ai.set({ compatModel: e.target.value.trim() })} aria-label="Model" />
              </SetRow>
              <SetRow title="API key" desc="Optional">
                <input className="input set-input" type="password" value={ai.compatKey} onChange={(e) => ai.set({ compatKey: e.target.value.trim() })} aria-label="API key" />
              </SetRow>
            </>
          )}
        </SetGroup>
      )}

      <SetGroup title="Check">
        <SetRow title="Test the assistant" desc="Keys stay in this browser, never on a Kashalo server. Kash only sees what it needs when you ask.">
          <button className="btn sm" onClick={() => send('Hi Kash, are you connected? Give me a one-line summary of my balances.')}>Test it</button>
        </SetRow>
      </SetGroup>
    </>
  )
}

function PreferencesSection() {
  const s = useStore()
  const [refreshing, setRefreshing] = useState(false)
  return (
    <>
      <SetGroup title="Money">
        <SetRow title="Main currency" desc="What your amounts are recorded in.">
          <select className="select set-input" value={s.currency} onChange={(e) => s.setCurrency(e.target.value)} aria-label="Main currency">
            {Object.entries(CURRENCIES).map(([k, v]) => <option key={k} value={k}>{v.symbol} {k} · {v.label}</option>)}
          </select>
        </SetRow>
        <SetRow title="Show amounts in" desc="Converted for display only.">
          <select className="select set-input" value={s.displayCurrency || s.currency} onChange={(e) => s.setDisplayCurrency(e.target.value)} aria-label="Show amounts in">
            {[...new Set([s.currency, ...DISPLAY_CURRENCIES.map((c) => c.code)])].map((k) => <option key={k} value={k}>{DISPLAY_CURRENCIES.find((c) => c.code === k)?.flag ?? CURRENCIES[k]?.symbol} {k}</option>)}
          </select>
        </SetRow>
        <SetRow title="Income plan" desc={s.plan ? s.plan.buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ') : 'How each income is split between your buckets.'}>
          {s.plan && <button className="btn sm ghost" onClick={() => s.setPlanSetup('choose')}>Switch</button>}
          <button className="btn sm" onClick={() => s.setPlanSetup(s.plan ? 'build' : 'choose')}>{s.plan ? 'Edit' : 'Choose a plan'}</button>
        </SetRow>
      </SetGroup>

      <SetGroup title="Exchange rates">
        <SetRow title="Keep rates live" desc={s.ratesLive ? `Updated ${ago(s.ratesUpdatedAt)}. Amounts typed in another currency are converted with these.` : 'Set by you. Live updates are off.'}>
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
          <Switch checked={s.ratesLive} onChange={s.setRatesLive} label="Keep rates live" />
        </SetRow>
        {DISPLAY_CURRENCIES.filter((c) => c.code !== s.currency).map((c) => {
          const v = +rateBetween(s.rates, s.currency, c.code).toPrecision(6)
          return (
            <SetRow key={c.code + s.currency + v} title={<>{c.flag} {c.code}</>} desc={`per 1 ${s.currency}`}>
              <input className="input sm num set-rate" inputMode="decimal" defaultValue={v} onBlur={(e) => { const n = Number(e.target.value.replace(/,/g, '')); if (n > 0 && Math.abs(n - v) > 1e-9) s.setRate(c.code, n) }} aria-label={`${c.code} per 1 ${s.currency}`} />
            </SetRow>
          )
        })}
      </SetGroup>

      <SetGroup title="Appearance">
        <SetRow title="Theme" desc="System follows your device.">
          <Seg value={s.theme} onChange={s.setTheme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </SetRow>
      </SetGroup>
    </>
  )
}

function BackupSection() {
  const s = useStore()
  return (
    <>
      <SetGroup title="Your bank login">
        <SetRow icon={<ShieldCheck size={16} />} title="No bank passwords, ever" desc="Kash never asks for bank passwords or PINs and never signs in to your bank apps." />
      </SetGroup>
      <BackupGroup />
      <SetGroup title="Start over">
        <SetRow title="Reset to sample data" desc="Look around with made-up accounts. You can undo straight after.">
          <button className="btn sm" onClick={() => { s.resetToSample(); s.notify('Sample data restored', true) }}><RotateCcw size={14} /> Reset</button>
        </SetRow>
        <SetRow title="Start fresh" desc="Clear everything on this device. You can undo straight after.">
          <button className="btn sm danger" onClick={() => { s.clearAll(); s.notify('Started fresh', true) }}><Trash2 size={14} /> Clear</button>
        </SetRow>
      </SetGroup>
    </>
  )
}

export function Settings() {
  const [tab, setTab] = useState<Section>('account')
  const Body = { account: AccountSection, assistant: AssistantSection, preferences: PreferencesSection, backup: BackupSection }[tab]
  return (
    <>
      <PageHeader title="Settings" />
      <div className="set-layout">
        <nav className="set-nav" aria-label="Settings sections">
          {SECTIONS.map((x) => (
            <button key={x.id} className={tab === x.id ? 'on' : ''} aria-current={tab === x.id ? 'page' : undefined} onClick={() => setTab(x.id)}>
              <x.icon size={15} strokeWidth={1.7} /> {x.label}
            </button>
          ))}
        </nav>
        <div className="set-body" key={tab}><Body /></div>
      </div>
    </>
  )
}
