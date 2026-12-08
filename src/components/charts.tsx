/**
 * The balancing scale, drawn as a small flat illustration. The left pan holds what's still out
 * (borrowed between accounts, not yet sent back), the right what's been paid back. The beam dips
 * toward whichever is heavier, and settles level, in green, once everything is square.
 */
const mix = (c: string, p: number, base = 'var(--surface)') => `color-mix(in srgb, ${c} ${p}%, ${base})`
const INK = (p: number) => mix('var(--ink)', p)

function Coins({ x, y, n, c }: { x: number; y: number; n: number; c: string }) {
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const yy = y - i * 6
        return (
          <g key={i}>
            <rect x={x - 11} y={yy - 3.5} width={22} height={6} fill={mix(c, 78, '#000')} />
            <ellipse cx={x} cy={yy + 2.5} rx={11} ry={3.6} fill={mix(c, 78, '#000')} />
            <ellipse cx={x} cy={yy - 3.5} rx={11} ry={3.6} fill={c} />
            <ellipse cx={x} cy={yy - 3.5} rx={5.5} ry={1.6} fill={mix(c, 55, '#fff')} />
          </g>
        )
      })}
    </g>
  )
}

function Pan({ x, y, c, stacks }: { x: number; y: number; c: string; stacks: [number, number] }) {
  return (
    <g style={{ transform: `translate(${x}px, ${y}px)`, transition: 'transform 0.9s cubic-bezier(.3,1.5,.5,1)' }}>
      <path d="M0 2 L-32 64 M0 2 L32 64" stroke="var(--ink-3)" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={0} cy={2} r={4} fill="var(--surface)" stroke="var(--ink-2)" strokeWidth={2} />
      <Coins x={-10} y={58} n={stacks[0]} c={c} />
      <Coins x={12} y={58} n={stacks[1]} c={c} />
      <path d="M-42 64 H42 A42 17 0 0 1 -42 64 Z" fill={mix(c, 22)} />
      <path d="M-42 64 H42 A42 17 0 0 1 22 76 A40 10 0 0 0 -42 64 Z" fill={mix(c, 34)} />
      <ellipse cx={0} cy={64} rx={42} ry={5} fill={mix(c, 14)} stroke={mix(c, 45)} strokeWidth={1.5} />
    </g>
  )
}

/** Up to five coins a stack, split over two stacks, by each side's share. */
const stacks = (v: number, total: number): [number, number] => {
  if (v <= 0) return [0, 0]
  const n = Math.max(1, Math.min(9, Math.round((v / Math.max(total, 1)) * 9)))
  return [Math.ceil(n / 2), Math.floor(n / 2)]
}

export function Scale({ out, back }: { out: number; back: number }) {
  const balanced = out < 0.01
  const total = out + back
  // Positive tilts the left (still out) side down.
  const tilt = balanced ? 0 : Math.max(-10, Math.min(10, ((out - back) / Math.max(total, 1)) * 10))
  const r = 100, cx = 160, cy = 58, t = (-tilt * Math.PI) / 180
  const L = { x: cx - r * Math.cos(t), y: cy - r * Math.sin(t) }
  const R = { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }
  const left = balanced ? 'var(--good)' : 'var(--warn)'
  const right = balanced ? 'var(--good)' : 'var(--accent)'
  return (
    <svg viewBox="0 0 320 230" width="100%" style={{ maxWidth: 240, display: 'block' }} role="img" aria-label={balanced ? 'Balanced: nothing still out' : 'Unbalanced: money still out between accounts'}>
      <circle cx={160} cy={120} r={98} fill="var(--sunken)" />
      <path d="M60 40 l3 -8 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 z" fill={mix('var(--accent)', 55)} />
      <circle cx={268} cy={34} r={3} fill={mix('var(--accent)', 35)} />
      <circle cx={252} cy={196} r={2.5} fill={mix('var(--accent)', 40)} />
      <circle cx={44} cy={170} r={4} fill={mix('var(--warn)', 35)} />
      <ellipse cx={160} cy={208} rx={74} ry={6} fill={INK(10)} />
      <rect x={152} y={60} width={16} height={132} rx={8} fill={INK(72)} />
      <rect x={160} y={60} width={8} height={132} fill={INK(86)} />
      <rect x={146} y={176} width={28} height={12} rx={6} fill={INK(64)} />
      <rect x={112} y={188} width={96} height={18} rx={9} fill={INK(82)} />
      <rect x={120} y={188} width={80} height={5} rx={2.5} fill={INK(58)} />
      <g style={{ transform: `rotate(${-tilt}deg)`, transformOrigin: `${cx}px ${cy}px`, transition: 'transform 0.9s cubic-bezier(.3,1.5,.5,1)' }}>
        <rect x={56} y={cy - 4} width={208} height={8} rx={4} fill={INK(82)} />
        <rect x={56} y={cy - 4} width={208} height={3} rx={1.5} fill={INK(62)} />
        <circle cx={60} cy={cy} r={6} fill={INK(82)} />
        <circle cx={260} cy={cy} r={6} fill={INK(82)} />
      </g>
      <Pan x={L.x} y={L.y} c={left} stacks={balanced ? [2, 1] : stacks(out, total)} />
      <Pan x={R.x} y={R.y} c={right} stacks={balanced ? [1, 2] : stacks(back, total)} />
      <circle cx={cx} cy={cy} r={13} fill="var(--brand)" />
      <circle cx={cx} cy={cy} r={13} fill="none" stroke={INK(82)} strokeWidth={3} />
      <circle cx={cx} cy={cy} r={4} fill={INK(82)} />
    </svg>
  )
}
