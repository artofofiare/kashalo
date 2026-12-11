import { useEffect, useRef, useState } from 'react'
import { DistortionWave, snapshot, type CaptureRequest, type DistortionWaveHandle } from 'distortion-waves'

/**
 * Distortion waves on cards. Press a call to action inside a card and a
 * colourful wave opens from that button, carrying the card's old look into its
 * new one and bending the card's own content as it passes.
 *
 * It works for every card without touching the pages: on press it pictures the
 * card as it is, lets the page update, pictures it again, and plays the wave
 * between the two pictures in a layer laid exactly over the card.
 */

const CARD = '.card, .soft-tile, .soft-ask'
const CTA = 'button.btn:not(.ghost):not(.icon-btn), button.pill-soft, [data-wave]'

type Run = {
  id: number
  rect: DOMRect
  radius: number
  background: string
  source: { x: number; y: number; w: number; h: number }
  type: 'vertical' | 'horizontal' | 'center'
  before: HTMLCanvasElement
  after: HTMLCanvasElement | null
}

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function opaque(el: Element): string {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const bg = getComputedStyle(n).backgroundColor
    if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg
  }
  return getComputedStyle(document.body).backgroundColor || '#fff'
}

async function picture(card: HTMLElement, w: number, h: number, background: string) {
  const shot = await snapshot(card, {
    width: w,
    height: h,
    scale: Math.min(2, devicePixelRatio || 1),
    background,
    skip: (el) => el instanceof HTMLElement && el.dataset.waveSkip !== undefined,
    // The app sets border-style: solid on everything with zero widths; spell
    // the widths out so the picture doesn't draw default 3px borders.
    force: (el) => {
      const c = getComputedStyle(el)
      return {
        'border-top-width': c.borderTopWidth, 'border-right-width': c.borderRightWidth,
        'border-bottom-width': c.borderBottomWidth, 'border-left-width': c.borderLeftWidth,
        'outline-width': c.outlineStyle === 'none' ? '0px' : c.outlineWidth,
      }
    },
  })
  return shot.canvas
}

export function CardWaves() {
  const [run, setRun] = useState<Run | null>(null)
  const busy = useRef(false)
  const seq = useRef(0)

  useEffect(() => {
    const onPress = (e: MouseEvent) => {
      if (busy.current || reduce()) return
      const btn = (e.target as Element | null)?.closest?.(CTA) as HTMLButtonElement | null
      if (!btn || btn.disabled) return
      const card = btn.closest(CARD) as HTMLElement | null
      if (!card || card.closest('.sheet, .modal, .menu-pop, [data-distortion-wave]')) return
      const rect = card.getBoundingClientRect()
      if (rect.width < 80 || rect.height < 60 || rect.bottom < 0 || rect.top > innerHeight) return
      busy.current = true
      const b = btn.getBoundingClientRect()
      const cs = getComputedStyle(card)
      const background = opaque(card)
      const radius = parseFloat(cs.borderTopLeftRadius) || 0
      const cx = (b.left + b.width / 2 - rect.left) / rect.width
      const cy = (b.top + b.height / 2 - rect.top) / rect.height
      const type: Run['type'] = cy > 0.62 ? 'vertical' : cx < 0.22 && rect.height > rect.width * 0.8 ? 'horizontal' : 'center'
      const source = { x: b.left - rect.left, y: b.top - rect.top, w: b.width, h: b.height }
      const id = ++seq.current
      // Picture it before React applies the press.
      picture(card, rect.width, rect.height, background)
        .then((before) => {
          if (id !== seq.current) return
          setRun({ id, rect, radius, background, source, type, before, after: null })
          // Then wait for the page to settle and picture the result.
          window.setTimeout(() => {
            if (!card.isConnected) { busy.current = false; setRun(null); return }
            const now = card.getBoundingClientRect()
            picture(card, now.width, now.height, background)
              .then((after) => setRun((r) => (r && r.id === id ? { ...r, rect: now, after } : r)))
              .catch(() => { busy.current = false; setRun(null) })
          }, 140)
        })
        .catch(() => { busy.current = false })
    }
    document.addEventListener('click', onPress, true)
    return () => document.removeEventListener('click', onPress, true)
  }, [])

  if (!run) return null
  const done = () => { busy.current = false; setRun(null) }
  return <WaveLayer key={run.id} run={run} onDone={done} />
}

function Canvas({ c }: { c: HTMLCanvasElement | null }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el || !c) return
    c.style.cssText = 'display:block;width:100%;height:100%'
    el.replaceChildren(c)
  }, [c])
  return <div ref={host} style={{ width: '100%', height: '100%' }} />
}

function WaveLayer({ run, onDone }: { run: Run; onDone: () => void }) {
  const wave = useRef<DistortionWaveHandle>(null)
  const ready = !!run.after
  const { rect } = run

  // The wave bends our two pictures, not the live layer that holds them.
  const capture = (req: CaptureRequest) => (req.slot === 'revealed' ? run.after ?? run.before : run.before)

  useEffect(() => {
    const t = window.setTimeout(onDone, 4000) // never leave a layer behind
    return () => window.clearTimeout(t)
  }, [onDone])

  return (
    <div
      aria-hidden
      data-wave-skip=""
      style={{
        position: 'fixed', left: rect.left, top: rect.top, width: rect.width, height: rect.height,
        zIndex: 60, pointerEvents: 'none', borderRadius: run.radius, overflow: 'hidden',
      }}
    >
      <DistortionWave
        ref={wave}
        revealed={ready}
        type={run.type}
        source={run.source}
        palette="colorful"
        cornerRadius={run.radius}
        capture={capture}
        live={false}
        reducedMotion="system"
        onFinish={(shown) => { if (shown) onDone() }}
        style={{ width: '100%', height: '100%', borderRadius: run.radius }}
        revealedContent={<div style={{ width: '100%', height: '100%', background: run.background }}><Canvas c={run.after} /></div>}
      >
        <div style={{ width: '100%', height: '100%', background: run.background }}><Canvas c={run.before} /></div>
      </DistortionWave>
    </div>
  )
}
