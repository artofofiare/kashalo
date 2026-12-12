import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Loan } from '../../lib/types'
import { money, toISO } from '../../lib/format'
import { TICK, compact } from './kit'

/** Monday of the week a date falls in. */
function weekOf(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return toISO(d)
}

/** Per week: money borrowed between accounts (by date borrowed) and paid back (by date paid). */
export function loanFlow(loans: Loan[], weeks = 8, today = toISO(new Date())) {
  const start = new Date(weekOf(today) + 'T00:00:00')
  const keys = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(start)
    d.setDate(d.getDate() - (weeks - 1 - i) * 7)
    return toISO(d)
  })
  const rows = keys.map((key) => ({ key, borrowed: 0, paid: 0 }))
  const at = new Map(keys.map((k, i) => [k, i]))
  for (const l of loans) {
    const o = at.get(weekOf(l.date))
    if (o !== undefined) rows[o].borrowed += l.amount
    if (l.status === 'balanced' && l.balancedAt) {
      const c = at.get(weekOf(l.balancedAt))
      if (c !== undefined) rows[c].paid += l.amount
    }
  }
  return rows
}

const label = (k: string) => new Date(k + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function LoanFlowChart({ loans, height = 180 }: { loans: Loan[]; height?: number }) {
  const data = loanFlow(loans)
  return (
    <ResponsiveContainer width="100%" height={height} debounce={60}>
      <BarChart data={data} margin={{ top: 6, right: 0, left: 0, bottom: 0 }} barGap={3}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="key" tickFormatter={label} tick={TICK} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v: number) => compact(v)} tick={TICK} axisLine={false} tickLine={false} width={44} />
        <Tooltip
          cursor={{ fill: 'var(--hover)' }}
          contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 12 }}
          labelFormatter={(k) => `Week of ${label(String(k))}`}
          formatter={(v, name) => [money(Number(v)), name === 'borrowed' ? 'Borrowed' : 'Paid back']}
        />
        <Bar dataKey="borrowed" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={14} animationDuration={650} animationEasing="ease-out" />
        <Bar dataKey="paid" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={14} animationDuration={650} animationEasing="ease-out" />
      </BarChart>
    </ResponsiveContainer>
  )
}
