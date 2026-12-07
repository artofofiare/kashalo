import { useRef } from 'react'
import { Scale, NotebookPen, FileSearch, PieChart, Wallet, Plug, ArrowRight, PanelRightOpen, SquarePen, Sparkles } from 'lucide-react'
import { useChat } from '../ai/chat'
import { useStore } from '../lib/store'
import { openLoans } from '../lib/finance'
import { KashComposer, KashThread, useKashConnected } from '../components/Assistant'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning.' : h < 18 ? 'Good afternoon.' : 'Good evening.'
}

const PROMPTS: { icon: typeof Scale; parts: [string, string, string]; prompt: string }[] = [
  { icon: Scale, parts: ['What do I need to ', 'send', ' today to balance everything?'], prompt: 'What do I need to send today to balance everything?' },
  { icon: NotebookPen, parts: ['Read my ', 'shared note', ' and turn it into to-dos'], prompt: 'Read my shared note and turn the new lines into to-dos.' },
  { icon: FileSearch, parts: ['Check my ', 'statement', ' for transfers I never recorded'], prompt: 'Check the loaded statement for transfers and costs I never recorded.' },
  { icon: PieChart, parts: ['Where did my ', 'spending', ' go this month?'], prompt: 'Where did my spending go this month?' },
  { icon: Wallet, parts: ['Give me a rundown of every ', 'account', ''], prompt: "Give me a quick rundown of each account: where it is, what it's for and whether it's where it should be." },
]

/** "New": Kash full screen. Minimise docks the same conversation into the side panel. */
export function New() {
  const chat = useChat()
  const { ai, connected, label } = useKashConnected()
  const setPage = useStore((s) => s.setPage)
  const lastPage = useStore((s) => s.lastPage)
  const open = useStore((s) => openLoans(s.loans).length)
  const bodyRef = useRef<HTMLDivElement>(null)
  const empty = chat.messages.length === 0 && !chat.busy

  const dock = () => {
    chat.setOpen(true)
    setPage(lastPage === 'new' ? 'overview' : lastPage)
  }

  const below = (
    <div className="composer-sub">
      <button onClick={() => setPage('settings')} title="Change the model in Settings">
        <span className={`status-dot ${connected ? '' : 'off'}`} /> {label}
      </button>
      <span className="spacer" />
      <button onClick={dock} title="Dock this chat to the side panel">
        <PanelRightOpen size={14} strokeWidth={1.6} /> Dock to side
      </button>
    </div>
  )

  return (
    <div className="kash-full">
      <div className="kf-head">
        <div className="row" style={{ gap: 8 }}>
          <div className={`kash-mark ${chat.busy ? 'busy' : ''}`}><Sparkles size={14} strokeWidth={1.8} /></div>
          <span style={{ fontWeight: 500 }}>Kash</span>
        </div>
        <span className="spacer" />
        {!empty && (
          <button className="btn sm" onClick={chat.clear}>
            <SquarePen size={13} strokeWidth={1.6} /> New chat
          </button>
        )}
        <button className="btn sm" onClick={dock} title="Minimise into the side panel">
          <PanelRightOpen size={13} strokeWidth={1.6} /> Dock
        </button>
      </div>

      <div className="kf-body" ref={bodyRef}>
        {empty ? (
          <div className="kf-col kf-empty">
            <h1 className="kf-hero">{greeting()} What should we balance?</h1>
            <p className="kf-hero-sub">
              {open ? `${open} loan${open === 1 ? '' : 's'} between your accounts ${open === 1 ? 'is' : 'are'} still open.` : 'Every account is square right now.'} Ask anything, or tell Kash what you moved.
            </p>
            <KashComposer placeholder="What would you like to do?" autoFocus below={below} />
            <div className="suggest">
              {PROMPTS.map((p) => (
                <button key={p.prompt} onClick={() => chat.send(p.prompt)}>
                  <p.icon size={15} strokeWidth={1.6} />
                  <span>{p.parts[0]}<b>{p.parts[1]}</b>{p.parts[2]}</span>
                </button>
              ))}
              {ai.provider === 'local' && (
                <button onClick={() => setPage('settings')}>
                  <Plug size={15} strokeWidth={1.6} />
                  <span>Connect <b>Claude</b> or a <b>Hugging Face</b> model for full conversation</span>
                  <ArrowRight size={14} strokeWidth={1.6} />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="kf-col kf-thread">
            <KashThread scrollRef={bodyRef} />
          </div>
        )}
      </div>

      {!empty && (
        <div className="kf-col kf-foot">
          <KashComposer placeholder="Reply to Kash…" autoFocus below={below} />
          <div className="kf-disclaimer">Kash can make mistakes. Every change it makes can be undone.</div>
        </div>
      )}
    </div>
  )
}
