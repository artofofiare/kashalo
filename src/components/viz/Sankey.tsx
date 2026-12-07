import { useState } from 'react'
import { money } from '../../lib/format'

export interface FlowNode {
  id: string
  label: string
  column: 0 | 1 | 2
  color: string
}
export interface FlowLink {
  source: string
  target: string
  value: number
}

const W = 640
const NODE_W = 10
const GAP = 14
const LABEL_W = 118

/**
 * A three-column money flow (income → accounts → spending). Ribbons take the
 * colour of where the money came from; the right-hand column shows each sink's
 * share. Hovering a node or a ribbon isolates its flows.
 */
export function Sankey({ nodes, links, height = 300 }: { nodes: FlowNode[]; links: FlowLink[]; height?: number }) {
  const [focus, setFocus] = useState<{ node?: string; link?: number } | null>(null)
  const live = links.filter((l) => l.value > 0)
  const inOf = (id: string) => live.filter((l) => l.target === id).reduce((x, l) => x + l.value, 0)
  const outOf = (id: string) => live.filter((l) => l.source === id).reduce((x, l) => x + l.value, 0)
  const used = nodes.filter((n) => inOf(n.id) + outOf(n.id) > 0)
  const size = (id: string) => Math.max(inOf(id), outOf(id))
  const cols = [0, 1, 2].map((c) => used.filter((n) => n.column === c).sort((a, b) => size(b.id) - size(a.id)))
  const colTotal = cols.map((c) => c.reduce((x, n) => x + size(n.id), 0))
  const k = Math.min(...cols.map((c, i) => (c.length ? (height - GAP * (c.length - 1)) / (colTotal[i] || 1) : Infinity)))
  const xs = [LABEL_W, (W - NODE_W) / 2, W - LABEL_W - NODE_W]

  const pos = new Map<string, { x: number; y: number; h: number }>()
  cols.forEach((c, ci) => {
    const span = c.reduce((x, n) => x + size(n.id) * k, 0) + GAP * (c.length - 1)
    let y = (height - span) / 2
    for (const n of c) {
      const h = Math.max(1, size(n.id) * k)
      pos.set(n.id, { x: xs[ci], y, h })
      y += h + GAP
    }
  })

  // Ribbons stack down each node's side in the order of the node on the other end.
  const outOff = new Map<string, number>()
  const inOff = new Map<string, number>()
  const order = (id: string) => pos.get(id)?.y ?? 0
  const ribbons = [...live]
    .sort((a, b) => order(a.target) - order(b.target) || order(a.source) - order(b.source))
    .map((l) => {
      const s = pos.get(l.source)
      const t = pos.get(l.target)
      if (!s || !t) return null
      const h = l.value * k
      const so = outOff.get(l.source) ?? 0
      const to = inOff.get(l.target) ?? 0
      outOff.set(l.source, so + h)
      inOff.set(l.target, to + h)
      const x0 = s.x + NODE_W
      const x1 = t.x
      const y0 = s.y + so
      const y1 = t.y + to
      const mx = (x0 + x1) / 2
      const d = `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1} L${x1},${y1 + h} C${mx},${y1 + h} ${mx},${y0 + h} ${x0},${y0 + h} Z`
      return { l, d }
    })
    .filter(Boolean) as { l: FlowLink; d: string }[]

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const touches = (l: FlowLink, id: string) => {
    if (l.source === id || l.target === id) return true
    // A middle node also lights the flows on its far side.
    const n = byId.get(id)
    if (n?.column === 0) return byId.get(l.source)?.column === 1 && live.some((x) => x.source === id && x.target === l.source)
    if (n?.column === 2) return byId.get(l.target)?.column === 1 && live.some((x) => x.target === id && x.source === l.target)
    return false
  }
  const litLink = (l: FlowLink, i: number) => !focus || (focus.link !== undefined ? focus.link === i : focus.node ? touches(l, focus.node) : true)
  const litNode = (id: string) => !focus || (focus.node ? focus.node === id || ribbons.some((r, i) => litLink(r.l, i) && (r.l.source === id || r.l.target === id)) : ribbons.some((r, i) => litLink(r.l, i) && (r.l.source === id || r.l.target === id)))
  const sinkTotal = colTotal[2] || 1

  return (
    <svg viewBox={`0 -6 ${W} ${height + 12}`} width="100%" className="vz-sankey" role="img" aria-label="Money flow from income through accounts to spending" onMouseLeave={() => setFocus(null)}>
      {ribbons.map((r, i) => {
        const src = byId.get(r.l.source)!
        return (
          <path
            key={i}
            d={r.d}
            fill={src.color}
            fillOpacity={litLink(r.l, i) ? (focus ? 0.5 : 0.28) : 0.06}
            onMouseEnter={() => setFocus({ link: i })}
            style={{ transition: 'fill-opacity 150ms ease' }}
          >
            <title>{`${src.label} → ${byId.get(r.l.target)?.label}: ${money(r.l.value, { cents: false })}`}</title>
          </path>
        )
      })}
      {used.map((n) => {
        const p = pos.get(n.id)!
        const lit = litNode(n.id)
        const v = size(n.id)
        const left = n.column === 0
        const right = n.column === 2
        const tx = left ? p.x - 8 : p.x + NODE_W + 6
        const anchor = left ? 'end' : 'start'
        const ty = p.y + p.h / 2
        return (
          <g key={n.id} onMouseEnter={() => setFocus({ node: n.id })} style={{ opacity: lit ? 1 : 0.3, transition: 'opacity 150ms ease' }}>
            <rect x={p.x} y={p.y} width={NODE_W} height={p.h} rx={3} fill={n.color} />
            <text x={tx} y={ty} textAnchor={anchor} dominantBaseline="middle" className={`vz-sankey-label ${n.column === 1 ? 'mid' : ''}`}>
              {n.label}
              {n.column !== 1 && (
                <tspan className="vz-sankey-v" dx={5}>{right ? `${((v / sinkTotal) * 100).toFixed(0)}%` : money(v, { cents: false, compact: true })}</tspan>
              )}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
