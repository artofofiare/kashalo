import { useEffect, useRef } from 'react'
import { ArrowUp, Check, RotateCcw, Square, Trash2, X, AlertCircle, Settings2, Sparkles } from 'lucide-react'
import { useChat, type ChatMessage } from '../ai/chat'
import { useAISettings, providerLabel } from '../ai/settings'
import { useStore } from '../lib/store'
import type { Page } from '../lib/types'

const SUGGESTIONS: Record<Page, string[]> = {
  overview: ['What do I need to send today?', 'How much did I spend this month?', 'How am I doing overall?'],
  accounts: ['Which account owes the most?', 'Is Bills on target?', 'Explain what each account is for'],
  ledger: ['Add 24.50 Chipotle to Everyday', 'Biggest spending categories this month', 'Bills lent Everyday 25 for lunch'],
  balance: ['What do I need to send?', 'Give me the fewest transfers', 'Sent 120 from Everyday to Bills'],
  note: ['Read my note', 'Import the note', 'What in the note is unclear?'],
  statements: ['Check the statement', 'Record all the transfers you found', 'Which costs were paid by the wrong account?'],
  settings: ['What can you do?', 'Which model are you using?'],
}

function Message({ m, onUndo }: { m: ChatMessage; onUndo: () => void }) {
  if (m.role === 'user') return <div className="msg from-user">{m.text}</div>
  const mutated = (m.actions ?? []).some((a) => a.mutated)
  return (
    <div className="msg from-kash">
      {(m.actions ?? []).map((a, i) => (
        <div key={i} className={`action ${a.mutated ? 'mut' : ''} ${a.error ? 'err' : ''}`} title={a.error}>
          {a.error ? <AlertCircle size={14} /> : <Check size={14} />}
          <span style={{ flex: 1 }}>{a.summary}</span>
        </div>
      ))}
      <div className={m.error ? 'msg error' : ''}>{m.text}</div>
      {mutated && (
        <div className="row" style={{ marginTop: 6 }}>
          {m.undone ? (
            <span className="tiny faint">Changes undone</span>
          ) : (
            <button className="btn sm ghost" onClick={onUndo}>
              <RotateCcw size={13} /> Undo these changes
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function Assistant() {
  const chat = useChat()
  const ai = useAISettings()
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const bodyRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' })
  }, [chat.messages.length, chat.busy, chat.live.length])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [chat.draft])

  const connected = ai.provider === 'local' || (ai.provider === 'anthropic' && !!ai.anthropicKey) || (ai.provider === 'huggingface' && !!ai.hfToken) || ai.provider === 'openai-compatible'

  return (
    <aside className={`assistant ${chat.open ? '' : 'closed'}`} aria-label="Kash assistant">
      <div className="as-head">
        <div className={`kash-mark ${chat.busy ? 'busy' : ''}`}><Sparkles size={17} strokeWidth={2} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="as-title">Kash</div>
          <div className="as-model">
            <span className={`status-dot ${connected ? '' : 'off'}`} />
            {providerLabel(ai)}
            {ai.provider === 'local' && ' · offline'}
          </div>
        </div>
        <button className="icon-btn" title="Assistant settings" onClick={() => setPage('settings')}>
          <Settings2 size={16} />
        </button>
        <button className="icon-btn" title="Clear conversation" onClick={chat.clear}>
          <Trash2 size={16} />
        </button>
        <button className="icon-btn" title="Hide (⌘J)" onClick={() => chat.setOpen(false)}>
          <X size={16} />
        </button>
      </div>

      <div className="as-body" ref={bodyRef}>
        {chat.messages.length === 0 && (
          <div className="stack" style={{ marginTop: 8 }}>
            <div className="as-hello">Good to see you.</div>
            <div className="muted">
              I keep an eye on your accounts, turn your shared note into to-dos, read statements, and tell you exactly what to send where to keep everything balanced.
            </div>
            {ai.provider === 'local' && (
              <div className="small faint">
                Running offline with simple commands. <a href="#" onClick={(e) => { e.preventDefault(); setPage('settings') }}>Connect Claude or a Hugging Face model</a> for full conversation.
              </div>
            )}
          </div>
        )}
        {chat.messages.map((m) => (
          <Message key={m.id} m={m} onUndo={() => chat.undoMessage(m.id)} />
        ))}
        {chat.busy && (
          <div className="msg from-kash">
            {chat.live.map((a, i) => (
              <div key={i} className={`action ${a.mutated ? 'mut' : ''}`}>
                <Check size={14} /> {a.summary}
              </div>
            ))}
            <div className="typing"><span /><span /><span /></div>
          </div>
        )}
      </div>

      <div className="as-foot">
        <div className="chips">
          {SUGGESTIONS[page].map((s) => (
            <button key={s} className="chip" disabled={chat.busy} onClick={() => chat.send(s)}>
              {s}
            </button>
          ))}
        </div>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            chat.send(chat.draft)
          }}
        >
          <textarea
            id="kash-input"
            ref={inputRef}
            rows={1}
            value={chat.draft}
            placeholder="Ask Kash, or tell it what you moved…"
            onChange={(e) => chat.setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                chat.send(chat.draft)
              }
            }}
          />
          {chat.busy ? (
            <button type="button" className="btn sm send" onClick={chat.stop} title="Stop" aria-label="Stop">
              <Square size={12} />
            </button>
          ) : (
            <button type="submit" className="btn sm primary send" disabled={!chat.draft.trim()} title="Send" aria-label="Send">
              <ArrowUp size={15} />
            </button>
          )}
        </form>
      </div>
    </aside>
  )
}
