import { useState } from 'react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TICK } from './kit'

export interface TrackPoint {
  key: string
  label: string
  value: number
  /** Not happened yet: drawn as an empty track. */
  future?: boolean
}

/**
 * Rounded bars standing in a light track, one per period. The hovered bar gets an
 * outline and the rest soften; the hovered index is reported so the card's
 * headline can count to it.
 */
export function TrackBars({
  data, height = 170, color = 'var(--accent)', onActive, highlight,
}: {
  data: TrackPoint[]
  height?: number | `${number}%`
  color?: string
  onActive?: (i: number | null) => void
  /** Index drawn as "today". */
  highlight?: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  const set = (i: number | null) => {
    setHover(i)
    onActive?.(i)
  }
  const max = Math.max(...data.map((d) => d.value), 1)
  return (
    <ResponsiveContainer width="100%" height={height} debounce={60}>
      <BarChart
        data={data}
        margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
        barCategoryGap="22%"
        onMouseMove={(st) => {
          const i = Number(st?.activeTooltipIndex)
          if (st?.isTooltipActive && Number.isFinite(i)) set(i)
        }}
        onMouseLeave={() => set(null)}
      >
        <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} tickMargin={8} interval={0} />
        <YAxis hide domain={[0, max * 1.08]} />
        <Tooltip content={() => null} cursor={false} />
        <Bar dataKey="value" radius={8} background={{ fill: 'var(--sunken)', radius: 8 }} animationDuration={650} animationEasing="ease-out">
          {data.map((d, i) => (
            <Cell
              key={d.key}
              fill={color}
              fillOpacity={d.future ? 0 : hover === null ? (i === highlight ? 1 : 0.75) : hover === i ? 1 : 0.35}
              stroke={hover === i ? 'var(--ink)' : 'none'}
              strokeWidth={hover === i ? 1.5 : 0}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
