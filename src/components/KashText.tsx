import { Fragment, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { useStore } from '../lib/store'
import { findAccount } from '../lib/finance'
import { AccountLogo } from './BankLogo'

const BULLET = /^\s*(?:[•\-*]|\d+[.)])\s+/
// "Send $640.00 from Everyday → Emergency Fund", "₦5,000 from Opay to Kuda"
const XFER = /^(?:send\s+)?((?:[^\d\s]{1,3}\s?)?[\d,]+(?:\.\d+)?)\s+from\s+(.+?)\s*(?:→|->|\bto\b)\s+(.+?)[.;]?$/i
const AMOUNT = /((?:[$€£₦¥]|NGN\s?|USD\s?)[\d,]+(?:\.\d+)?)/g

/** Counts words across one reply, so each word can arrive a beat after the last. */
type Stream = { n: number } | null

/** Streaming text: each word resolves out of a soft blur, a beat after the one before. */
function words(text: string, st: Stream): ReactNode {
  if (!st) return text
  return text.split(/(\s+)/).map((w, k) => (/^\s*$/.test(w) ? w : <span key={k} className="sw" style={{ ['--i' as string]: Math.min(st.n++, 90) }}>{w}</span>))
}

function inline(text: string, st: Stream = null): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{words(part.slice(2, -2), st)}</strong>
    return (
      <Fragment key={i}>
        {part.split(AMOUNT).map((p, j) => (j % 2 ? <span key={j} className={`num amt ${st ? 'sw' : ''}`} style={st ? { ['--i' as string]: Math.min(st.n++, 90) } : undefined}>{p}</span> : words(p, st)))}
      </Fragment>
    )
  })
}

function Side({ text }: { text: string }) {
  const accounts = useStore((s) => s.accounts)
  const plan = useStore((s) => s.plan)
  const acc = findAccount(accounts, text, plan)
  return (
    <span className="kx-side">
      {acc && <AccountLogo account={acc} size={20} />}
      {acc && /\(.+\)\s*$/.test(text) ? (
        <span className="kx-two">
          <span className="kx-nm">{acc.name}</span>
          <span className="kx-sub">{text.replace(/\s*\(.+\)\s*$/, '')}</span>
        </span>
      ) : (
        <span className="kx-nm">{text}</span>
      )}
    </span>
  )
}

type Block = { kind: 'p'; lines: string[] } | { kind: 'ul'; items: string[] } | { kind: 'xfers'; items: RegExpMatchArray[] }

function blocks(text: string): Block[] {
  const out: Block[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    const last = out[out.length - 1]
    if (!line.trim()) { out.push({ kind: 'p', lines: [] }); continue }
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, '')
      if (last?.kind === 'ul') last.items.push(item)
      else out.push({ kind: 'ul', items: [item] })
    } else if (last?.kind === 'p' && last.lines.length) last.lines.push(line)
    else out.push({ kind: 'p', lines: [line] })
  }
  return out
    .filter((b) => b.kind !== 'p' || b.lines.length)
    .map((b) => {
      if (b.kind !== 'ul') return b
      const m = b.items.map((x) => x.match(XFER))
      return m.every(Boolean) ? { kind: 'xfers', items: m as RegExpMatchArray[] } : b
    })
}

/** Kash's reply, with lists of transfers shown as rows you can scan. */
export function KashText({ text, stream }: { text: string; stream?: boolean }) {
  const st: Stream = stream ? { n: 0 } : null
  return (
    <div className={`kash-text ${stream ? 'streaming' : ''}`}>
      {blocks(text).map((b, i) =>
        b.kind === 'p' ? (
          <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, st)}</Fragment>)}</p>
        ) : b.kind === 'ul' ? (
          <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, st)}</li>)}</ul>
        ) : (
          <div key={i} className="kx-list">
            {b.items.map((m, j) => (
              <div key={j} className={`kx-row ${st ? 'sw' : ''}`} style={st ? { ['--i' as string]: Math.min((st.n += 4), 90) } : undefined}>
                <Side text={m[2].trim()} />
                <ArrowRight size={12} className="kx-arrow" />
                <Side text={m[3].trim()} />
                <span className="kx-amt num">{m[1]}</span>
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  )
}
