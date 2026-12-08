import type { Contact } from './types'

/** Finds a contact by id, exact name, email, or a name that starts with or contains the text. */
export function findContact(contacts: Contact[], text: string | undefined | null): Contact | undefined {
  const q = text?.trim().toLowerCase()
  if (!q) return undefined
  return (
    contacts.find((c) => c.id === text) ??
    contacts.find((c) => c.name.toLowerCase() === q) ??
    contacts.find((c) => c.email?.toLowerCase() === q) ??
    contacts.find((c) => c.name.toLowerCase().startsWith(q)) ??
    contacts.find((c) => q.length >= 3 && c.name.toLowerCase().includes(q))
  )
}

/** Money in and out per contact, from ledger entries that name them. */
export function contactTotals(transactions: { contactId?: string; amount: number }[]) {
  const out: Record<string, { in: number; out: number; n: number }> = {}
  for (const t of transactions) {
    if (!t.contactId) continue
    const r = (out[t.contactId] ??= { in: 0, out: 0, n: 0 })
    if (t.amount > 0) r.in = +(r.in + t.amount).toFixed(2)
    else r.out = +(r.out - t.amount).toFixed(2)
    r.n += 1
  }
  return out
}
