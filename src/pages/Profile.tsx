import { useMemo, useState } from 'react'
import { Camera, MapPin, Mail } from 'lucide-react'
import { useStore, type Profile as ProfileT } from '../lib/store'
import { useAuth } from '../lib/auth'
import { toAvatar } from '../lib/avatar'
import { money, todayISO } from '../lib/format'
import type { Page } from '../lib/types'
import { PageHeader } from '../components/PageHeader'
import { Field, FieldRow } from '../components/forms'
import { initials } from '../components/Account'

const COUNTRY_CODES = ['NG', 'GH', 'KE', 'ZA', 'EG', 'MA', 'RW', 'UG', 'TZ', 'CM', 'SN', 'CI', 'GB', 'IE', 'US', 'CA', 'MX', 'BR', 'AR', 'FR', 'DE', 'NL', 'BE', 'ES', 'PT', 'IT', 'CH', 'SE', 'NO', 'DK', 'FI', 'PL', 'AE', 'SA', 'QA', 'TR', 'IN', 'PK', 'SG', 'MY', 'PH', 'ID', 'CN', 'JP', 'KR', 'AU', 'NZ']

export const flagOf = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)))

function countryName(code: string) {
  try { return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code } catch { return code }
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Days on which something was logged, with how many things. */
function useActivity() {
  const transactions = useStore((s) => s.transactions)
  const settlements = useStore((s) => s.settlements)
  return useMemo(() => {
    const days = new Map<string, number>()
    for (const t of transactions) days.set(t.date, (days.get(t.date) ?? 0) + 1)
    for (const x of settlements) days.set(x.date, (days.get(x.date) ?? 0) + 1)
    return days
  }, [transactions, settlements])
}

function streakOf(days: Map<string, number>) {
  const d = new Date()
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

/** The last year of days logged, a column per week. */
function Activity({ days }: { days: Map<string, number> }) {
  const weeks = 53
  const end = new Date()
  const start = new Date(end)
  start.setDate(end.getDate() - end.getDay() - (weeks - 1) * 7)
  const cols: { date: string; n: number; future: boolean }[][] = []
  const months: { col: number; label: string }[] = []
  const d = new Date(start)
  for (let w = 0; w < weeks; w++) {
    const col = []
    for (let i = 0; i < 7; i++) {
      const k = ymd(d)
      if (d.getDate() === 1) months.push({ col: w, label: d.toLocaleDateString(undefined, { month: 'short' }) })
      col.push({ date: k, n: days.get(k) ?? 0, future: d > end })
      d.setDate(d.getDate() + 1)
    }
    cols.push(col)
  }
  const level = (n: number) => (n === 0 ? 0 : n < 2 ? 1 : n < 4 ? 2 : 3)
  return (
    <div className="heat">
      <div className="heat-grid" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
        {cols.map((col, w) => (
          <div key={w} className="heat-col">
            {col.map((c) => <span key={c.date} className={`heat-cell l${level(c.n)} ${c.future ? 'future' : ''}`} title={c.future ? undefined : `${new Date(c.date + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: ${c.n ? `${c.n} logged` : 'nothing logged'}`} />)}
          </div>
        ))}
      </div>
      <div className="heat-months" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
        {months.map((m) => <span key={m.col + m.label} style={{ gridColumn: m.col + 1 }}>{m.label}</span>)}
      </div>
    </div>
  )
}

const BACK_LABEL: Partial<Record<Page, string>> = { settings: 'Settings', overview: 'Home', plan: 'Plan', accounts: 'Accounts', contacts: 'Contacts', ledger: 'Ledger', balance: 'Balance', bills: 'Bills', note: 'Shared note', statements: 'Statements', bank: 'Connect bank', new: 'Kash', chats: 'Chats', profile: 'Settings' }

export function Profile() {
  const s = useStore()
  const session = useAuth((a) => a.session)
  const days = useActivity()
  const p: ProfileT = s.profile ?? { firstName: '', lastName: '', email: session?.email ?? '' }
  const [draft, setDraft] = useState<ProfileT>(p)
  const up = (x: Partial<ProfileT>) => setDraft((d) => ({ ...d, ...x }))
  const dirty = JSON.stringify(draft) !== JSON.stringify(p)
  const name = `${p.firstName} ${p.lastName}`.trim() || session?.name || 'Guest'

  const firstSeen = useMemo(() => {
    const dates = [...s.accounts.map((a) => a.openedAt), ...s.transactions.map((t) => t.date)].filter(Boolean) as string[]
    return dates.sort()[0] ?? todayISO()
  }, [s.accounts, s.transactions])
  const since = p.since ?? session?.createdAt?.slice(0, 10) ?? firstSeen
  const month = todayISO().slice(0, 7)
  const balanced = s.settlements.filter((x) => x.date.startsWith(month)).reduce((t, x) => t + x.amount, 0)
  const streak = streakOf(days)

  const save = (next: ProfileT) => {
    s.setProfile({ ...next, firstName: next.firstName.trim(), lastName: next.lastName.trim(), email: next.email.trim().toLowerCase(), about: next.about?.trim() || undefined, since: next.since ?? since })
  }
  const pick = async (f: File | undefined) => {
    if (!f) return
    const avatar = await toAvatar(f, 192)
    save({ ...p, avatar })
    setDraft((d) => ({ ...d, avatar }))
    s.notify('Picture updated')
  }

  const tiles = [
    { k: 'Member since', v: new Date(since + 'T00:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) },
    { k: 'Main currency', v: s.currency },
    { k: 'Income plan', v: s.plan?.name ?? 'Not set' },
    { k: 'Accounts tracked', v: String(s.accounts.filter((a) => !a.archived).length) },
    { k: `Balanced in ${new Date().toLocaleDateString(undefined, { month: 'short' })}`, v: money(balanced) },
    { k: 'Streak', v: `${streak} day${streak === 1 ? '' : 's'}` },
  ]

  return (
    <>
      <PageHeader title="Profile" sub="Who you are in Kashalo." back={{ label: BACK_LABEL[s.prevPage ?? 'settings'] ?? 'Back', onClick: () => s.setPage(s.prevPage && s.prevPage !== 'profile' ? s.prevPage : 'settings') }} />
      <div className="prof">
        <section className="prof-hero">
          <label className="prof-avatar" title="Change picture">
            {p.avatar ? <img src={p.avatar} alt="" /> : <span>{p.firstName ? initials(p) : 'K'}</span>}
            <span className="prof-cam"><Camera size={16} /></span>
            <input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <h2 className="prof-name">{name}</h2>
          <div className="prof-meta">
            {p.email && <span><Mail size={13} /> {p.email}</span>}
            {p.country && <span><MapPin size={13} /> {flagOf(p.country)} {countryName(p.country)}</span>}
          </div>
          {p.about && <p className="prof-about">{p.about}</p>}
        </section>

        <section className="prof-stats">
          {tiles.map((t) => (
            <div key={t.k} className="prof-stat">
              <div className="prof-stat-v num">{t.v}</div>
              <div className="prof-stat-k">{t.k}</div>
            </div>
          ))}
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Days logged</h2>
            <span className="hint">Anything added or sent, by day</span>
          </div>
          <Activity days={days} />
        </section>

        <section className="card">
          <div className="card-head"><h2 className="card-title">Details</h2></div>
          <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(draft); s.notify('Profile saved') }}>
            <FieldRow>
              <Field label="First name"><input className="input" value={draft.firstName} onChange={(e) => up({ firstName: e.target.value })} autoComplete="given-name" /></Field>
              <Field label="Last name"><input className="input" value={draft.lastName} onChange={(e) => up({ lastName: e.target.value })} autoComplete="family-name" /></Field>
            </FieldRow>
            <FieldRow>
              <Field label="Email"><input className="input" type="email" value={draft.email} onChange={(e) => up({ email: e.target.value })} autoComplete="email" /></Field>
              <Field label="Country">
                <select className="select" value={draft.country ?? ''} onChange={(e) => up({ country: e.target.value || undefined })}>
                  <option value="">Choose a country</option>
                  {COUNTRY_CODES.map((c) => ({ c, n: countryName(c) })).sort((a, b) => a.n.localeCompare(b.n)).map(({ c, n }) => <option key={c} value={c}>{flagOf(c)}  {n}</option>)}
                </select>
              </Field>
            </FieldRow>
            <Field label="About" counter={`${(draft.about ?? '').length}/160`}>
              <textarea className="textarea" rows={3} maxLength={160} value={draft.about ?? ''} onChange={(e) => up({ about: e.target.value })} placeholder="A line about you or what you’re saving towards." />
            </Field>
            <div className="row" style={{ gap: 10 }}>
              {p.avatar && <button type="button" className="link small" onClick={() => { const { avatar: _, ...rest } = p; save(rest); setDraft((d) => ({ ...d, avatar: undefined })) }}>Remove picture</button>}
              <span className="spacer" />
              {dirty && <button type="button" className="btn ghost" onClick={() => setDraft(p)}>Cancel</button>}
              <button type="submit" className="btn primary" disabled={!dirty || !draft.firstName.trim()}>Save</button>
            </div>
          </form>
        </section>
      </div>
    </>
  )
}
