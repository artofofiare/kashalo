import type { CSSProperties } from 'react'

/** A placeholder block with a soft grey shimmer moving across it while content loads. */
export function Skeleton({ w = '100%', h = 14, r = 8, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <i className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden />
}

/** A white card holding a title line, a figure and a few rows: the shape of most cards in the app. */
function CardSkeleton({ rows = 3, h }: { rows?: number; h?: number }) {
  return (
    <div className="skel-card" style={{ minHeight: h }}>
      <Skeleton w={96} h={13} />
      <Skeleton w={140} h={24} style={{ marginTop: 4 }} />
      {Array.from({ length: rows }, (_, i) => (
        <div className="row" key={i} style={{ gap: 10, marginTop: 6 }}>
          <Skeleton w={28} h={28} r={99} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Skeleton w={`${70 - i * 12}%`} h={11} />
            <Skeleton w={`${44 - i * 6}%`} h={9} />
          </div>
          <Skeleton w={56} h={11} />
        </div>
      ))}
    </div>
  )
}

/** Shown while a page's code loads: laid out like a page (headline, cards, list), so nothing jumps when it arrives. */
export function PageSkeleton({ home = false }: { home?: boolean }) {
  return (
    <div className="page-skel" role="status" aria-label="Loading">
      {home ? (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}><Skeleton w={380} h={36} r={99} /><Skeleton w={190} h={36} r={10} /></div>
          <Skeleton w="min(580px, 80%)" h={30} style={{ margin: '32px 0 20px' }} />
          <div className="page-skel-row">
            <Skeleton h={169} r={20} /><Skeleton h={169} r={20} /><Skeleton h={169} r={20} />
          </div>
          <Skeleton h={140} r={22} style={{ marginTop: 17 }} />
        </>
      ) : (
        <>
          <Skeleton w={200} h={28} />
          <Skeleton w={340} h={13} style={{ margin: '12px 0 24px' }} />
          <div className="page-skel-row">
            <CardSkeleton rows={1} /><CardSkeleton rows={1} /><CardSkeleton rows={1} />
          </div>
          <div style={{ marginTop: 16 }}><CardSkeleton rows={5} /></div>
        </>
      )}
    </div>
  )
}
