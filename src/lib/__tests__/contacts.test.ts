import { describe, expect, it } from 'vitest'
import { contactTotals, findContact } from '../contacts'
import type { Contact } from '../types'

const people: Contact[] = [
  { id: 'c1', name: 'Northwind Studio', kind: 'customer', email: 'pay@northwind.example' },
  { id: 'c2', name: 'Sam (friend)', kind: 'person' },
  { id: 'c3', name: 'Auto-invest bot', kind: 'bot' },
]

describe('contacts', () => {
  it('finds by id, name, email or the start of a name', () => {
    expect(findContact(people, 'c2')?.name).toBe('Sam (friend)')
    expect(findContact(people, 'northwind studio')?.id).toBe('c1')
    expect(findContact(people, 'pay@northwind.example')?.id).toBe('c1')
    expect(findContact(people, 'Sam')?.id).toBe('c2')
    expect(findContact(people, 'invest')?.id).toBe('c3')
    expect(findContact(people, 'zz')).toBeUndefined()
    expect(findContact(people, '')).toBeUndefined()
  })
  it('adds up money in and out per contact', () => {
    const t = contactTotals([
      { contactId: 'c1', amount: 500 },
      { contactId: 'c1', amount: 250.5 },
      { contactId: 'c2', amount: -40 },
      { amount: -10 },
    ])
    expect(t).toEqual({ c1: { in: 750.5, out: 0, n: 2 }, c2: { in: 0, out: 40, n: 1 } })
  })
})
