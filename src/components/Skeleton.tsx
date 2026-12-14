import type { CSSProperties } from 'react'

/** A soft placeholder block that gently shimmers while content loads. */
export function Skeleton({ w = '100%', h = 14, r = 8, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <i className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden />
}

/** Shown while a page's code loads: the page's shape, so nothing jumps when it arrives. */
export function PageSkeleton({ home = false }: { home?: boolean }) {
  return (
    <div className="page-skel" role="status" aria-label="Loading">
      {home ? (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}><Skeleton w={380} h={36} r={99} /><Skeleton w={180} h={34} r={10} /></div>
          <Skeleton w="min(560px, 70%)" h={34} style={{ margin: '40px 0 22px' }} />
        </>
      ) : (
        <>
          <Skeleton w={180} h={30} />
          <Skeleton w={320} h={14} style={{ margin: '10px 0 26px' }} />
        </>
      )}
      <div className="page-skel-row">
        <Skeleton h={home ? 150 : 110} r={20} />
        <Skeleton h={home ? 150 : 110} r={20} />
        <Skeleton h={home ? 150 : 110} r={20} />
      </div>
      <Skeleton h={home ? 96 : 220} r={20} style={{ marginTop: 16 }} />
      <Skeleton h={240} r={20} style={{ marginTop: 16 }} />
    </div>
  )
}
