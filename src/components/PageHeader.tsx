import type { ReactNode } from 'react'
import { ChevronLeft, Sparkles } from 'lucide-react'
import { useChat } from '../ai/chat'
import { smoothly } from '../lib/transition'

export interface Tab<T extends string> {
  value: T
  label: string
}

/** Page title, optional sub-line and tabs, with Kash one click away on the right. */
export function PageHeader<T extends string>({
  title,
  sub,
  actions,
  tabs,
  tab,
  onTab,
  back,
}: {
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
  tabs?: Tab<T>[]
  tab?: T
  onTab?: (t: T) => void
  /** A way back to where the person came from: a chevron in front of the title. */
  back?: { label: string; onClick: () => void }
}) {
  const open = useChat((s) => s.open)
  const setOpen = useChat((s) => s.setOpen)
  return (
    <>
      <header className="topbar">
        <div>
          <div className="headline-row">
            {back && <button className="topbar-back" onClick={back.onClick} aria-label={`Back to ${back.label}`} title={`Back to ${back.label}`}><ChevronLeft size={22} strokeWidth={1.8} /></button>}
            <h1 className="headline">{title}</h1>
          </div>
          {sub && <div className="sub">{sub}</div>}
        </div>
        <div className="topbar-actions">
          {actions}
          {!open && (
            <button
              className="btn sm"
              onClick={() => {
                smoothly(() => setOpen(true))
                setTimeout(() => document.getElementById('kash-input')?.focus(), 320)
              }}
              title="Ask Kash in the side panel (⌘J)"
            >
              <Sparkles size={14} strokeWidth={1.6} color="var(--brass)" /> Ask Kash
            </button>
          )}
        </div>
      </header>
      {tabs && (
        <div className="seg page-tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.value} role="tab" aria-selected={t.value === tab} className={t.value === tab ? 'on' : ''} onClick={() => onTab?.(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
