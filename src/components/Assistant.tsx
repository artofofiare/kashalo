import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowRight, ArrowUp, Check, RotateCcw, Square, X, AlertCircle, Sparkles, Maximize2, SquarePen, Zap } from 'lucide-react'
import { useChat, type ChatMessage } from '../ai/chat'
import { useAISettings, providerLabel } from '../ai/settings'
import { useStore } from '../lib/store'
import type { Page } from '../lib/types'

const SUGGESTIONS: Record<Page, string[]> = {
  new: ['What do I need to send today?', 'How am I doing overall?'],
  overview: ['What do I need to send today?', 'How much did I spend this month?', 'How am I doing overall?'],
  accounts: ['Which account owes the most?', 'Is Bills on target?', 'Explain what each account is for'],
  ledger: ['Add 24.50 Chipotle to Everyday', 'Biggest spending categories this month', 'Bills lent Everyday 25 for lunch'],
  balance: ['What do I need to send?', 'Give me the fewest transfers', 'Sent 120 from Everyday to Bills'],
  note: ['Read my note', 'Import the note', 'What in the note is unclear?'],
  statements: ['Check the statement', 'Record all the transfers you found', 'Which costs were paid by the wrong account?'],
  settings: ['What can you do?', 'Which model are you using?'],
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
  new: 'New', overview: 'Home', accounts: 'Accounts', ledger: 'Ledger', balance: 'Balance', note: 'Shared note', statements: 'Statements', settings: 'Settings',
}

function Message({ m, onUndo }: { m: ChatMessage; onUndo: () => void }) {
  const setPage = useStore((s) => s.setPage)
  const setOpen = useChat((s) => s.setOpen)
  const here = useStore((s) => s.page)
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
      <div className={m.error ? 'msg error' : ''}>{m.text}</div>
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
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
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
          <div className="typing"><span /><span /><span /></div>
        </div>
      )}
    </div>
  )
}

/** Prompt box shared by both views; the draft carries over when you dock or expand. */
export function KashComposer({ placeholder = 'Ask Kash, or tell it what you moved…', autoFocus, below }: { placeholder?: string; autoFocus?: boolean; below?: ReactNode }) {
  const chat = useChat()
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [chat.draft])
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])
  const ready = !!chat.draft.trim()
  return (
    <div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          chat.send(chat.draft)
        }}
      >
        <Zap size={15} strokeWidth={1.6} className="lead" />
        <textarea
          id="kash-input"
          ref={ref}
          rows={1}
          value={chat.draft}
          placeholder={placeholder}
          aria-label="Message Kash"
          onChange={(e) => chat.setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              chat.send(chat.draft)
            }
          }}
        />
        {chat.busy ? (
          <button type="button" className="btn send ready" onClick={chat.stop} title="Stop" aria-label="Stop">
            <Square size={11} />
          </button>
        ) : (
          <button type="submit" className={`btn send ${ready ? 'ready' : ''}`} disabled={!ready} title="Send" aria-label="Send">
            <ArrowUp size={15} />
          </button>
        )}
      </form>
      {below}
    </div>
  )
}

/** Kash docked as a side panel, available on every page except the full-screen view. */
export function Assistant() {
  const chat = useChat()
  const { ai, connected, label } = useKashConnected()
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const bodyRef = useRef<HTMLDivElement>(null)

  return (
    <aside className={`assistant ${chat.open ? '' : 'closed'}`} aria-label="Kash assistant">
      <div className="as-head">
        <div className={`kash-mark ${chat.busy ? 'busy' : ''}`}><Sparkles size={14} strokeWidth={1.8} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="as-title">Kash</div>
          <button className="as-model" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => setPage('settings')} title="Assistant settings">
            <span className={`status-dot ${connected ? '' : 'off'}`} />
            {label}
          </button>
        </div>
        <button className="icon-btn" title="New chat" aria-label="New chat" onClick={chat.clear}>
          <SquarePen size={15} strokeWidth={1.6} />
        </button>
        <button className="icon-btn" title="Open full screen" aria-label="Open full screen" onClick={() => setPage('new')}>
          <Maximize2 size={15} strokeWidth={1.6} />
        </button>
        <button className="icon-btn" title="Hide (⌘J)" aria-label="Hide Kash" onClick={() => chat.setOpen(false)}>
          <X size={16} strokeWidth={1.6} />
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
        <KashThread scrollRef={bodyRef} />
      </div>

      <div className="as-foot">
        <div className="chips">
          {SUGGESTIONS[page].map((s) => (
            <button key={s} className="chip" disabled={chat.busy} onClick={() => chat.send(s)}>
              {s}
            </button>
          ))}
        </div>
        <KashComposer />
      </div>
    </aside>
  )
}
