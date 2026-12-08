import type { ReactNode } from 'react'

/** A titled card of settings rows. */
export function SetGroup({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="set-group">
      <div className="set-group-head"><h3>{title}</h3>{extra}</div>
      <div className="set-card">{children}</div>
    </section>
  )
}

/** Label and description on the left, the control on the right. `stack` puts the control underneath. */
export function SetRow({ title, desc, icon, off, stack, children }: { title: ReactNode; desc?: ReactNode; icon?: ReactNode; off?: boolean; stack?: boolean; children?: ReactNode }) {
  return (
    <div className={`set-row ${stack ? 'stack' : ''} ${off ? 'off' : ''}`}>
      {icon && <span className="set-ic">{icon}</span>}
      <div className="set-text">
        <div className="set-title">{title}</div>
        {desc && <div className="set-desc">{desc}</div>}
      </div>
      {children && <div className="set-ctl">{children}</div>}
    </div>
  )
}

/** The one on/off switch. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch-row">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    </label>
  )
}
