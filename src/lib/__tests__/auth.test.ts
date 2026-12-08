import { beforeEach, describe, expect, it } from 'vitest'

// The mock keeps its data in localStorage; give the test runner a small stand-in.
const mem = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
}

const { LocalAuthService, AuthError, passwordProblem } = await import('../auth')

describe('mock auth service', () => {
  beforeEach(() => mem.clear())

  it('signs up, verifies with the code and logs back in', async () => {
    const a = new LocalAuthService()
    const s = await a.signUp({ name: 'Sam Tester', email: 'Sam@Example.com', password: 'abc12345' })
    expect(s.email).toBe('sam@example.com')
    expect(s.verified).toBe(false)
    expect(a.current()?.userId).toBe(s.userId)
    const code = a.previewCode('sam@example.com')!
    expect(code).toMatch(/^\d{6}$/)
    await expect(a.verifyEmail('sam@example.com', code === '000000' ? '111111' : '000000')).rejects.toBeInstanceOf(AuthError)
    expect((await a.verifyEmail('sam@example.com', code)).verified).toBe(true)
    await a.logOut()
    expect(a.current()).toBeNull()
    await expect(a.logIn({ email: 'sam@example.com', password: 'wrong123' })).rejects.toThrow('Email or password is wrong')
    expect((await a.logIn({ email: 'sam@example.com', password: 'abc12345' })).name).toBe('Sam Tester')
  })

  it('never stores the password itself', async () => {
    const a = new LocalAuthService()
    await a.signUp({ name: 'Sam', email: 'sam@example.com', password: 'abc12345' })
    expect([...mem.values()].join('')).not.toContain('abc12345')
  })

  it('refuses duplicates and weak passwords', async () => {
    const a = new LocalAuthService()
    await a.signUp({ name: 'Sam', email: 'sam@example.com', password: 'abc12345' })
    await expect(a.signUp({ name: 'Sam', email: 'SAM@example.com', password: 'abc12345' })).rejects.toThrow(/already an account/)
    expect(passwordProblem('short1')).toBeTruthy()
    expect(passwordProblem('lettersonly')).toBeTruthy()
    expect(passwordProblem('letters123')).toBeNull()
  })

  it('resets a password with a code, and answers the same for unknown emails', async () => {
    const a = new LocalAuthService()
    await a.signUp({ name: 'Sam', email: 'sam@example.com', password: 'abc12345' })
    await a.requestReset('nobody@example.com')
    expect(a.previewCode('nobody@example.com')).toBeUndefined()
    await a.requestReset('sam@example.com')
    await a.resetPassword({ email: 'sam@example.com', code: a.previewCode('sam@example.com')!, password: 'new12345' })
    await a.logOut()
    await expect(a.logIn({ email: 'sam@example.com', password: 'abc12345' })).rejects.toBeInstanceOf(AuthError)
    expect((await a.logIn({ email: 'sam@example.com', password: 'new12345' })).email).toBe('sam@example.com')
  })
})
