import { useThemeColors } from './ui'

/** The balancing scale: tilts toward the side that is owed money. */
export function Scale({ owed, total }: { owed: number; total: number }) {
  const tilt = total === 0 ? 0 : Math.max(-12, Math.min(12, (owed / Math.max(total, 1)) * 12))
  const balanced = total < 0.01
  const c = useThemeColors()
  return (
    <svg viewBox="0 0 240 150" width="100%" style={{ maxWidth: 190 }} role="img" aria-label={balanced ? 'Balanced' : 'Unbalanced'}>
      <line x1="120" y1="28" x2="120" y2="128" stroke={c.ink3} strokeWidth="3" strokeLinecap="round" />
      <path d="M90 132 h60" stroke={c.ink3} strokeWidth="4" strokeLinecap="round" />
      <circle cx="120" cy="26" r="7" fill={c.s1} />
      <g style={{ transform: `rotate(${balanced ? 0 : tilt}deg)`, transformOrigin: '120px 30px', transition: 'transform 0.9s cubic-bezier(.3,1.6,.5,1)' }}>
        <line x1="40" y1="30" x2="200" y2="30" stroke={c.ink2} strokeWidth="3" strokeLinecap="round" />
        <g>
          <line x1="44" y1="30" x2="30" y2="78" stroke={c.ink3} />
          <line x1="44" y1="30" x2="58" y2="78" stroke={c.ink3} />
          <path d="M24 78 h40 a20 10 0 0 1 -40 0z" fill={balanced ? c.good : c.s2} opacity="0.9" />
        </g>
        <g>
          <line x1="196" y1="30" x2="182" y2="78" stroke={c.ink3} />
          <line x1="196" y1="30" x2="210" y2="78" stroke={c.ink3} />
          <path d="M176 78 h40 a20 10 0 0 1 -40 0z" fill={balanced ? c.good : c.accent} opacity="0.85" />
        </g>
      </g>
    </svg>
  )
}
