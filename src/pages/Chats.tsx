import { useMemo, useState } from 'react'
import { MessageSquare, Plus, Search, Trash2 } from 'lucide-react'
import { useChat, type Chat } from '../ai/chat'
import { useStore } from '../lib/store'
import { smoothly } from '../lib/transition'
import { PageHeader } from '../components/PageHeader'
import { Empty } from '../components/ui'

const when = (t: number) => {
  const d = new Date(t)
  const days = Math.floor((Date.now() - t) / 86_400_000)
  if (days < 1 && d.getDate() === new Date().getDate()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'short' })
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

const lastLine = (c: Chat) => {
  const m = [...c.messages].reverse().find((x) => x.role === 'assistant' && x.text.trim()) ?? c.messages[c.messages.length - 1]
  return m?.text.replace(/[*_#`>]/g, '').replace(/\s+/g, ' ').trim() ?? ''
}

/** Every conversation with Kash: search, open, or delete one or many. */
export function Chats() {
  const chats = useChat((c) => c.chats)
  const setPage = useStore((s) => s.setPage)
  const notify = useStore((s) => s.notify)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState(false)

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? chats.filter((c) => c.title.toLowerCase().includes(t) || c.messages.some((m) => m.text.toLowerCase().includes(t))) : chats
  }, [chats, q])

  const open = (id: string) => smoothly(() => { useChat.getState().openChat(id); setPage('new') })
  const toggle = (id: string) => { setConfirm(false); setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n }) }
  const allOn = shown.length > 0 && shown.every((c) => picked.has(c.id))
  const remove = (ids: string[]) => {
    const del = useChat.getState().deleteChat
    ids.forEach(del)
    setPicked(new Set())
    setConfirm(false)
    notify(ids.length === 1 ? 'Chat deleted' : `${ids.length} chats deleted`)
  }

  return (
    <>
      <PageHeader
        title="Chats"
        sub={chats.length ? `${chats.length} conversation${chats.length === 1 ? '' : 's'} with Kash, newest first.` : 'Your conversations with Kash.'}
        actions={<button className="btn sm primary" onClick={() => smoothly(() => { useChat.getState().newChat(); setPage('new') })}><Plus size={14} /> New chat</button>}
      />
      {chats.length === 0 ? (
        <section className="card"><Empty title="No chats yet">Ask Kash anything from New (⌘K) and it shows up here.</Empty></section>
      ) : (
        <section className="card chats-card">
          <div className="chats-bar">
            <label className="search chats-search"><Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" aria-label="Search chats" /></label>
            <span className="spacer" />
            {picked.size > 0 ? (
              <>
                <span className="tiny faint">{picked.size} selected</span>
                <button className="btn sm ghost" onClick={() => { setPicked(new Set()); setConfirm(false) }}>Clear</button>
                <button className={`btn sm ${confirm ? 'danger-solid' : 'danger'}`} onClick={() => (confirm ? remove([...picked]) : setConfirm(true))}>
                  <Trash2 size={13} /> {confirm ? `Delete ${picked.size} for good?` : 'Delete'}
                </button>
              </>
            ) : (
              <button className="btn sm ghost" onClick={() => setPicked(new Set(shown.map((c) => c.id)))} disabled={!shown.length}>Select all</button>
            )}
          </div>
          <div className="chats-list" role="list">
            <label className="chat-row chat-head">
              <input type="checkbox" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(shown.map((c) => c.id)))} aria-label="Select all shown" />
              <span className="tiny faint">{shown.length === chats.length ? 'All chats' : `${shown.length} of ${chats.length}`}</span>
            </label>
            {shown.map((c) => (
              <div key={c.id} role="listitem" className={`chat-row ${picked.has(c.id) ? 'on' : ''}`}>
                <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select “${c.title}”`} />
                <button className="chat-open" onClick={() => open(c.id)}>
                  <span className="chat-ic"><MessageSquare size={14} /></span>
                  <span className="chat-text">
                    <b>{c.title}</b>
                    <span className="faint">{lastLine(c)}</span>
                  </span>
                  <span className="chat-meta tiny faint">{c.messages.length} msg · {when(c.updatedAt)}</span>
                </button>
                <button className="icon-btn chat-del" aria-label={`Delete “${c.title}”`} title="Delete chat" onClick={() => remove([c.id])}><Trash2 size={14} /></button>
              </div>
            ))}
            {shown.length === 0 && <div className="tiny faint" style={{ padding: '14px 4px' }}>No chats match “{q}”.</div>}
          </div>
        </section>
      )}
    </>
  )
}
