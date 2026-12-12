import { beforeEach, describe, expect, it } from 'vitest'

// Stores persist to localStorage; give the runner a small stand-in.
const mem = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
}
// zustand's persist looks for window.localStorage.
;(globalThis as { window?: unknown }).window = globalThis

const { useStore } = await import('../store')
const { LocalAuthService } = await import('../auth')
const { switchToAccount, switchToGuest, dataKey, GUEST_DATA, readSaved } = await import('../accountData')

const addAcc = (name: string) => useStore.getState().addAccount({ name, institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 100, aliases: [], colorSlot: 1 })
const names = () => useStore.getState().accounts.map((a) => a.name)

describe('per-account data', () => {
  beforeEach(async () => {
    await switchToGuest()
    mem.clear()
    useStore.getState().clearAll()
  })

  it('carries guest data into a new account, then keeps accounts apart', async () => {
    addAcc('Guest wallet')
    const svc = new LocalAuthService()
    const ada = await svc.signUp({ name: 'Ada Lovelace', email: 'ada@example.com', password: 'abcdef12' })
    const r = await switchToAccount(ada, { carryGuest: true })
    expect(r.carried).toBe(true)
    expect(names()).toEqual(['Guest wallet'])
    expect(readSaved(GUEST_DATA)).toBeNull()
    addAcc('Ada savings')
    expect(readSaved(dataKey(ada.userId))?.state.accounts).toHaveLength(2)

    // Undo can't reach back into another person's data.
    expect(useStore.getState().history.length).toBeGreaterThan(0)
    await switchToGuest()
    expect(names()).toEqual([])
    expect(useStore.getState().history).toEqual([])

    const bob = await svc.signUp({ name: 'Bob', email: 'bob@example.com', password: 'abcdef12' })
    await switchToAccount(bob, { carryGuest: true })
    expect(names()).toEqual([])

    await switchToAccount(ada)
    expect(names()).toEqual(['Guest wallet', 'Ada savings'])
  })

  it('leaves guest data alone when the person says no', async () => {
    addAcc('Mine as a guest')
    const svc = new LocalAuthService()
    const cy = await svc.signUp({ name: 'Cy', email: 'cy@example.com', password: 'abcdef12' })
    const r = await switchToAccount(cy, { carryGuest: false })
    expect(r.carried).toBe(false)
    expect(names()).toEqual([])
    await switchToGuest()
    expect(names()).toEqual(['Mine as a guest'])
  })
})
