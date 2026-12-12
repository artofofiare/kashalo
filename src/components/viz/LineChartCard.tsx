import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TICK, compact } from './kit'

export interface LinePoint {
  key: string
  value: number
  /** Optional comparison series, drawn dashed behind. */
  compare?: number
}

/** The marker that rides the line under the cursor: a dot with a slow pulse ring. */
export function PulseDot({ cx, cy, color = 'var(--accent)' }: { cx?: number; cy?: number; color?: string }) {
  if (cx === undefined || cy === undefined) return null
  return (
    <g className="vz-pulse" style={{ ['--c' as string]: color }}>
      <circle cx={cx} cy={cy} r={9} className="vz-pulse-ring" />
      <circle cx={cx} cy={cy} r={4} fill={color} stroke="var(--surface)" strokeWidth={2} />
    </g>
  )
}

/**
 * A monotone line with a flat 6% tint beneath (no gradient), a dashed cursor, and
 * a pulsing dot that follows the pointer. Reports the hovered index so the card's
 * headline can swap to it.
 */
export function LineChartViz({
  data, height = 190, color = 'var(--accent)', onActive, axis = 'right', xTicks, formatX, domainPad = 0.12, zeroBase,
}: {
  data: LinePoint[]
  height?: number
  color?: string
  onActive?: (i: number | null) => void
  axis?: 'right' | 'none'
  xTicks?: string[]
  formatX?: (k: string) => string
  domainPad?: number
  zeroBase?: boolean
}) {
  if (!data.length) return <div style={{ height }} />
  const vals = data.flatMap((d) => [d.value, d.compare ?? d.value])
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const pad = (max - min) * domainPad || Math.abs(max) * 0.05 || 100
  const lo = zeroBase ? 0 : min - pad
  const hasCompare = data.some((d) => d.compare !== undefined)
  return (
    <ResponsiveContainer width="100%" height={height} debounce={60}>
      <ComposedChart
        data={data}
        margin={{ top: 10, right: 2, left: 2, bottom: 0 }}
        onMouseMove={(st) => {
          const i = Number(st?.activeTooltipIndex)
          if (st?.isTooltipActive && Number.isFinite(i)) onActive?.(i)
        }}
        onMouseLeave={() => onActive?.(null)}
      >
        <XAxis dataKey="key" hide={!xTicks && !formatX} ticks={xTicks} tickFormatter={formatX} tick={TICK} axisLine={false} tickLine={false} tickMargin={8} interval="preserveStartEnd" />
        <YAxis
          hide={axis === 'none'}
          orientation="right"
          domain={[lo, max + pad]}
          tickCount={4}
          tickFormatter={compact}
          tick={TICK}
          axisLine={false}
          tickLine={false}
          width={48}
        />
        <Tooltip content={() => null} cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1, strokeDasharray: '4 4' }} />
        {hasCompare && (
          <Line dataKey="compare" type="monotone" stroke="var(--color-chart-neutral)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />
        )}
        <Area dataKey="value" type="monotone" stroke="none" fill={color} fillOpacity={0.06} baseValue={lo} isAnimationActive={false} activeDot={false} />
        <Line dataKey="value" type="monotone" stroke={color} strokeWidth={2} dot={false} activeDot={<PulseDot color={color} />} animationDuration={650} animationEasing="ease-out" connectNulls={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
