import { useState, type ReactNode } from 'react'
import { Sparkles } from 'lucide-react'
import { useChat } from '../ai/chat'

/** Page title plus the "Ask Kash" bar: the assistant is always one keystroke away. */
export function PageHeader({ title, sub, placeholder }: { title: string; sub?: ReactNode; placeholder?: string }) {
  const send = useChat((s) => s.send)
  const [q, setQ] = useState('')
  return (
    <header className="topbar">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      <form
        className="ask-bar"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) send(q)
          setQ('')
        }}
        onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement)?.focus()}
      >
        <Sparkles size={16} color="var(--brass)" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder ?? 'Ask Kash anything…'} aria-label="Ask Kash" />
        <span className="kbd">⌘K</span>
      </form>
    </header>
  )
}
