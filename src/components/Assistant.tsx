import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, RotateCcw, X, AlertCircle, Maximize2, SquarePen } from 'lucide-react'
import { useChat, type ChatMessage } from '../ai/chat'
import { useViewport } from '../lib/viewport'
import { sendWithFiles } from '../ai/sendWithFiles'
import { Composer } from './Composer'
import { KashText } from './KashText'
import { DotMatrix } from './motionKit'
import { smoothly } from '../lib/transition'
import { useAISettings, providerLabel } from '../ai/settings'
import { useStore } from '../lib/store'
import { BrandIcon } from './Brand'
import type { Page } from '../lib/types'

const SUGGESTIONS: Record<Page, string[]> = {
  new: ['What do I need to send today?', 'How am I doing overall?'],
  overview: ['How was my week?', 'What do I need to send today?', 'What will my cash look like in 30 days?'],
  plan: ['What do I still need to send?', 'Recommend a plan for me', '1200 came into Everyday'],
  contacts: ['Who paid me the most this year?', 'Add a contact', 'What did I spend with each contact?'],
  accounts: ['Which account owes the most?', 'Is Bills on target?', 'Explain what each account is for'],
  ledger: ['Add 24.50 Chipotle to Everyday', 'Biggest spending categories this month', 'Bills lent Everyday 25 for lunch'],
  balance: ['What do I need to send?', 'Give me the fewest transfers', 'Sent 120 from Everyday to Bills'],
  bills: ['What bills are due this week?', 'How much do my subscriptions cost?', 'What will my cash look like in 30 days?'],
  note: ['Read my note', 'Import the note', 'What in the note is unclear?'],
  statements: ['Check the statement', 'Record all the transfers you found', 'Which costs were paid by the wrong account?'],
  bank: ['How do bank alerts work?', 'What’s waiting for review?', 'Is my bank password safe?'],
  settings: ['What can you do?', 'Which model are you using?'],
  profile: ['How much did I balance this month?', 'How am I doing overall?'],
  chats: ['How am I doing overall?', 'What do I need to send today?'],
  notifications: ['What do I need to send today?', 'What bills are due this week?'],
}

export function useKashConnected() {
  const ai = useAISettings()
  const connected =
    ai.provider === 'local' ||
    (ai.provider === 'anthropic' && !!ai.anthropicKey) ||
    (ai.provider === 'huggingface' && !!ai.hfToken) ||
    ai.provider === 'openai-compatible'
  return { ai, connected, label: providerLabel(ai) + (ai.provider === 'local' ? ' · offline' : '') }
}

const PAGE_LABEL: Record<Page, string> = {
  new: 'New', overview: 'Home', plan: 'Plan', accounts: 'Accounts', contacts: 'Contacts', ledger: 'Ledger', balance: 'Balance', bills: 'Bills', note: 'Shared note', statements: 'Statements', bank: 'Connect bank', settings: 'Settings', profile: 'Profile', chats: 'Chats', notifications: 'Notifications',
}

const OPENED_AT = Date.now()
const SHOWN = new Set<string>()

function Message({ m, onUndo }: { m: ChatMessage; onUndo: () => void }) {
  const setPage = useStore((s) => s.setPage)
  const setOpen = useChat((s) => s.setOpen)
  const here = useStore((s) => s.page)
  // Replies that arrived while the app was open stream in word by word, once.
  const [fresh] = useState(() => m.role === 'assistant' && m.at > OPENED_AT && !SHOWN.has(m.id))
  useEffect(() => { SHOWN.add(m.id) }, [m.id])
  if (m.role === 'user') return <div className="msg from-user">{m.text}</div>
  const mutated = (m.actions ?? []).some((a) => a.mutated)
  return (
    <div className="msg from-kash">
      {(m.actions ?? []).map((a, i) => (
        <div key={i} className={`action ${a.mutated ? 'mut' : ''} ${a.error ? 'err' : ''}`} title={a.error}>
          {a.error ? <AlertCircle size={13} /> : <Check size={13} />}
          <span style={{ flex: 1 }}>{a.summary}</span>
        </div>
      ))}
      {m.error ? <div className="msg error">{m.text}</div> : <KashText text={m.text} stream={fresh} />}
      {m.link && m.link !== here && (
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm" onClick={() => { setOpen(true); setPage(m.link!) }}>
            Open {PAGE_LABEL[m.link]} <ArrowRight size={12} />
          </button>
        </div>
      )}
      {mutated && (
        <div className="row" style={{ marginTop: 6 }}>
          {m.undone ? (
            <span className="tiny faint">Changes undone</span>
          ) : (
            <button className="btn sm ghost" onClick={onUndo}>
              <RotateCcw size={12} /> Undo these changes
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** The conversation itself. The same messages show full screen and in the side panel. */
export function KashThread({ scrollRef }: { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const chat = useChat()
  const first = useRef(true)
  useEffect(() => {
    // Land at the latest message straight away when the chat moves between panel and full screen; glide after that.
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: first.current ? 'auto' : 'smooth' })
    first.current = false
  }, [chat.messages.length, chat.busy, chat.live.length, scrollRef])
  return (
    <div className="thread">
      {chat.messages.map((m) => (
        <Message key={m.id} m={m} onUndo={() => chat.undoMessage(m.id)} />
      ))}
      {chat.busy && (
        <div className="msg from-kash">
          {chat.live.map((a, i) => (
            <div key={i} className={`action ${a.mutated ? 'mut' : ''}`}>
              <Check size={13} /> {a.summary}
            </div>
          ))}
          <div className="kash-thinking"><DotMatrix /> <span className="shimmer-text">{chat.live.length ? 'Working on it' : 'Thinking'}</span></div>
        </div>
      )}
    </div>
  )
}

/** Kash's chat box in the panel and full screen; the draft carries over when you dock or expand. */
export function KashComposer({ placeholder, autoFocus, below, inputId = 'kash-input', shared = true }: { placeholder?: string; autoFocus?: boolean; below?: ReactNode; inputId?: string; shared?: boolean }) {
  const chat = useChat()
  return (
    <div className={shared ? 'vt-composer' : ''}>
      <Composer
        id={inputId}
        value={chat.draft}
        onChange={chat.setDraft}
        onSend={(text, files) => { chat.setDraft(''); void sendWithFiles(text, files) }}
        placeholder={placeholder}
        autoFocus={autoFocus}
        busy={chat.busy}
        onStop={chat.stop}
      />
      {below}
    </div>
  )
}

/** Kash docked as a side panel, available on every page except the full-screen view. */
export function Assistant({ hidden = false }: { hidden?: boolean }) {
  const chat = useChat()
  const { ai } = useKashConnected()
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const bodyRef = useRef<HTMLDivElement>(null)
  const vp = useViewport()
  const shown = (vp === 'desktop' ? chat.open : chat.sheet) && !hidden

  return (
    <aside className={`assistant ${shown ? '' : 'closed'} ${vp !== 'desktop' ? `as-${vp}` : ''}`} aria-label="Kash assistant" aria-hidden={!shown} inert={!shown || undefined}>
      <div className="as-head">
        <div className="as-title"><BrandIcon size={18} /> Kash</div>
        <span className="spacer" />
        <button className="kf-icon" title="New chat" aria-label="New chat" onClick={chat.newChat}>
          <SquarePen size={16} strokeWidth={1.6} />
        </button>
        <button className="kf-icon" title="Open full screen" aria-label="Open full screen" onClick={() => smoothly(() => setPage('new'))}>
          <Maximize2 size={16} strokeWidth={1.6} />
        </button>
        <button className="kf-icon" title="Hide (⌘J)" aria-label="Hide Kash" onClick={() => smoothly(() => chat.setOpen(false))}>
          <X size={17} strokeWidth={1.6} />
        </button>
      </div>

      <div className="as-body" ref={bodyRef}>
        {chat.messages.length === 0 && (
          <div className="stack" style={{ marginTop: 4, marginBottom: 18 }}>
            <div className="as-hello">Good to see you.</div>
            <div className="muted small">
              I keep an eye on your accounts, turn your shared note into to-dos, read statements, and tell you exactly what to send where to keep everything balanced.
            </div>
            {ai.provider === 'local' && (
              <div className="tiny faint">
                Running offline with simple commands. <a href="#" onClick={(e) => { e.preventDefault(); setPage('settings') }}>Connect Claude or a Hugging Face model</a> for full conversation.
              </div>
            )}
          </div>
        )}
        {!hidden && <div className={shown ? 'vt-thread' : ''}><KashThread scrollRef={bodyRef} /></div>}
      </div>

      <div className="as-foot">
        <div className="chips">
          {SUGGESTIONS[page].map((s) => (
            <button key={s} className="chip" disabled={chat.busy} onClick={() => chat.send(s)}>
              {s}
            </button>
          ))}
        </div>
        {!hidden && <KashComposer inputId={shown ? 'kash-input' : 'kash-input-docked'} shared={shown} />}
      </div>
    </aside>
  )
}
