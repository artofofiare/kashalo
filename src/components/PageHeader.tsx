import { SegPill } from './motion'
import type { ReactNode } from 'react'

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
}: {
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
  tabs?: Tab<T>[]
  tab?: T
  onTab?: (t: T) => void
}) {
  return (
    <>
      <header className="topbar page-head enter" style={{ ['--i' as string]: 1 }}>
        <div className="page-head-text">
          <h1 className="headline page-title">{title}</h1>
          {sub && <div className="sub page-sub">{sub}</div>}
        </div>
        {actions && <div className="topbar-actions page-actions">{actions}</div>}
      </header>
      {tabs && (
        <div className="seg page-tabs enter" role="tablist" style={{ ['--i' as string]: 1.5 }}>
<SegPill />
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
