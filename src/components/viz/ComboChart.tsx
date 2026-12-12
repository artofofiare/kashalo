import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PulseDot } from './LineChartCard'
import { TICK, compact } from './kit'

export interface ComboPoint {
  key: string
  income: number
  spending: number
}

export type ComboSeries = 'income' | 'spending' | 'net'

export const COMBO_COLORS: Record<ComboSeries, string> = {
  income: 'var(--series-1)',
  spending: 'var(--series-2)',
  net: 'var(--ink)',
}

/**
 * Income and spending as rounded bars on the left axis, net cash flow as a cased
 * line on the right axis. `focus` (a series id, from the legend or the stat tiles)
 * darkens that series and dims the rest.
 */
export function ComboChart({
  data, height = 240, focus, onActive, formatX,
}: {
  data: ComboPoint[]
  height?: number
  focus?: ComboSeries | null
  onActive?: (i: number | null) => void
  formatX?: (k: string) => string
}) {
  const rows = data.map((d) => ({ ...d, net: +(d.income - d.spending).toFixed(2) }))
  const op = (s: ComboSeries) => (!focus || focus === s ? 1 : 0.22)
  return (
    <ResponsiveContainer width="100%" height={height} debounce={60}>
      <ComposedChart
        data={rows}
        margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
        barGap={4}
        barCategoryGap="28%"
        onMouseMove={(st) => {
          const i = Number(st?.activeTooltipIndex)
          if (st?.isTooltipActive && Number.isFinite(i)) onActive?.(i)
        }}
        onMouseLeave={() => onActive?.(null)}
      >
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="key" tickFormatter={formatX} tick={TICK} axisLine={false} tickLine={false} tickMargin={8} />
        <YAxis yAxisId="l" tickFormatter={compact} tick={TICK} axisLine={false} tickLine={false} width={48} tickCount={4} />
        <YAxis yAxisId="r" orientation="right" tickFormatter={compact} tick={TICK} axisLine={false} tickLine={false} width={48} tickCount={4} />
        <ReferenceLine yAxisId="r" y={0} stroke="var(--line-strong)" />
        <Tooltip content={() => null} cursor={{ fill: 'var(--sunken)', opacity: 0.7 }} />
        <Bar yAxisId="l" dataKey="income" radius={[6, 6, 6, 6]} maxBarSize={16} animationDuration={650} animationEasing="ease-out">
          {rows.map((r) => <Cell key={r.key} fill={COMBO_COLORS.income} fillOpacity={op('income')} />)}
        </Bar>
        <Bar yAxisId="l" dataKey="spending" radius={[6, 6, 6, 6]} maxBarSize={16} animationDuration={650} animationEasing="ease-out">
          {rows.map((r) => <Cell key={r.key} fill={COMBO_COLORS.spending} fillOpacity={op('spending')} />)}
        </Bar>
        {/* The casing: a wider surface-coloured stroke under the net line keeps it legible over the bars. */}
        <Line yAxisId="r" dataKey="net" type="monotone" stroke="var(--surface)" strokeWidth={5} strokeOpacity={op('net')} dot={false} activeDot={false} isAnimationActive={false} />
        <Line
          yAxisId="r"
          dataKey="net"
          type="monotone"
          stroke={COMBO_COLORS.net}
          strokeWidth={1.75}
          strokeOpacity={op('net')}
          dot={{ r: 2.5, fill: COMBO_COLORS.net, strokeWidth: 0, fillOpacity: op('net') }}
          activeDot={<PulseDot color="var(--ink)" />}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
