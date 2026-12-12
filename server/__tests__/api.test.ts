// @vitest-environment node
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApi, type ApiRequest } from '../api.ts'
import type { Mail } from '../mail.ts'

function setup(extra: Partial<Parameters<typeof createApi>[0]> = {}) {
  const mails: Mail[] = []
  const api = createApi({
    dataFile: join(mkdtempSync(join(tmpdir(), 'kash-')), 'db.json'),
    mail: { resendKey: '', from: '', outbox: '/dev/null', capture: (m) => void mails.push(m) },
    googleClientId: 'cid',
    appUrl: 'http://localhost:5173',
    verifyGoogle: async (cred) => ({ sub: `g-${cred}`, email: `${cred}@gmail.com`, emailVerified: true, name: 'Gee User' }),
    ...extra,
  })
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, ip = '1.1.1.1') => {
    const req: ApiRequest = { method, path, body, ip, headers: { cookie, 'content-type': 'application/json' } }
    const r = await api.handle(req)
    const sc = r.headers?.['set-cookie']
    if (typeof sc === 'string') cookie = sc.split(';')[0]
    return r as { status: number; body: Record<string, any> }
  }
  const lastCode = () => mails.at(-1)!.code!
  return { api, call, mails, lastCode, logout: () => { cookie = '' } }
}

describe('Kashalo API', () => {
  it('signs up, verifies by emailed code, logs out and back in', async () => {
    const t = setup()
    const r = await t.call('POST', '/auth/signup', { name: 'Ada Obi', email: 'Ada@Example.com', password: 'secret123' })
    expect(r.status).toBe(201)
    expect(r.body.user.email).toBe('ada@example.com')
    expect(r.body.user.verified).toBe(false)
    expect(JSON.stringify(r.body)).not.toContain('scrypt')
    expect(t.mails[0].to).toBe('ada@example.com')

    expect((await t.call('POST', '/auth/verify', { code: '000000' === t.lastCode() ? '111111' : '000000' })).status).toBe(400)
    const v = await t.call('POST', '/auth/verify', { code: t.lastCode() })
    expect(v.body.user.verified).toBe(true)

    await t.call('POST', '/auth/logout', {})
    expect((await t.call('GET', '/auth/me')).body.user).toBeNull()
    expect((await t.call('POST', '/auth/login', { email: 'ada@example.com', password: 'wrong1234' })).status).toBe(401)
    const l = await t.call('POST', '/auth/login', { email: 'ada@example.com', password: 'secret123' })
    expect(l.status).toBe(200)
    expect((await t.call('GET', '/auth/me')).body.user.name).toBe('Ada Obi')
  })

  it('refuses duplicate emails and weak passwords', async () => {
    const t = setup()
    await t.call('POST', '/auth/signup', { name: 'A', email: 'a@x.co', password: 'secret123' })
    expect((await t.call('POST', '/auth/signup', { name: 'B', email: 'a@x.co', password: 'secret123' })).status).toBe(409)
    expect((await t.call('POST', '/auth/signup', { name: 'C', email: 'c@x.co', password: 'short' })).status).toBe(400)
  })

  it('resets a password with an emailed code, and stays quiet about unknown emails', async () => {
    const t = setup()
    await t.call('POST', '/auth/signup', { name: 'A', email: 'a@x.co', password: 'secret123' })
    t.logout()
    const before = t.mails.length
    expect((await t.call('POST', '/auth/reset/request', { email: 'nobody@x.co' })).status).toBe(200)
    expect(t.mails.length).toBe(before)
    await t.call('POST', '/auth/reset/request', { email: 'a@x.co' })
    expect((await t.call('POST', '/auth/reset', { email: 'a@x.co', code: t.lastCode(), password: 'newpass456' })).status).toBe(200)
    expect((await t.call('POST', '/auth/login', { email: 'a@x.co', password: 'newpass456' })).status).toBe(200)
  })

  it('locks a code after five wrong tries', async () => {
    const t = setup()
    await t.call('POST', '/auth/signup', { name: 'A', email: 'a@x.co', password: 'secret123' })
    const good = t.lastCode()
    const wrong = good === '123456' ? '654321' : '123456'
    for (let i = 0; i < 5; i++) await t.call('POST', '/auth/verify', { code: wrong })
    expect((await t.call('POST', '/auth/verify', { code: good })).status).toBe(400)
  })

  it('changes password and email, then deletes the account with its data', async () => {
    const t = setup()
    await t.call('POST', '/auth/signup', { name: 'A', email: 'a@x.co', password: 'secret123' })
    expect((await t.call('POST', '/account/password', { current: 'nope', password: 'another789' })).status).toBe(400)
    expect((await t.call('POST', '/account/password', { current: 'secret123', password: 'another789' })).status).toBe(200)
    await t.call('POST', '/account/email', { email: 'new@x.co', password: 'another789' })
    expect(t.mails.at(-1)!.to).toBe('new@x.co')
    const e = await t.call('POST', '/account/email/confirm', { code: t.lastCode() })
    expect(e.body.user.email).toBe('new@x.co')
    await t.call('PUT', '/data', { data: { accounts: [1] } })
    expect((await t.call('POST', '/account/delete', { password: 'wrong' })).status).toBe(400)
    expect((await t.call('POST', '/account/delete', { password: 'another789' })).status).toBe(200)
    expect((await t.call('GET', '/auth/me')).body.user).toBeNull()
    expect((await t.call('POST', '/auth/login', { email: 'new@x.co', password: 'another789' })).status).toBe(401)
    expect(Object.keys(t.api.db.data.blobs)).toHaveLength(0)
  })

  it('keeps each account’s data apart', async () => {
    const t = setup()
    await t.call('POST', '/auth/signup', { name: 'A', email: 'a@x.co', password: 'secret123' })
    await t.call('PUT', '/data', { data: { who: 'a' } })
    t.logout()
    await t.call('POST', '/auth/signup', { name: 'B', email: 'b@x.co', password: 'secret123' })
    expect((await t.call('GET', '/data')).body.data).toBeNull()
    t.logout()
    expect((await t.call('GET', '/data')).status).toBe(401)
    await t.call('POST', '/auth/login', { email: 'a@x.co', password: 'secret123' })
    expect((await t.call('GET', '/data')).body.data).toEqual({ who: 'a' })
  })

  it('credits the inviter and links Google sign-in to the same email', async () => {
    const t = setup()
    const a = await t.call('POST', '/auth/signup', { name: 'Ada Obi', email: 'ada@x.co', password: 'secret123' })
    const code = a.body.user.refCode
    expect((await t.call('GET', `/invite/${code}`)).body.firstName).toBe('Ada')
    t.logout()
    const g = await t.call('POST', '/auth/google', { credential: 'bola', ref: code })
    expect(g.body.created).toBe(true)
    expect(g.body.user.provider).toBe('google')
    t.logout()
    await t.call('POST', '/auth/login', { email: 'ada@x.co', password: 'secret123' })
    expect((await t.call('GET', '/account/referrals')).body.joined).toBe(1)
  })

  it('rejects non-JSON posts and rate limits logins', async () => {
    const t = setup()
    const r = await t.api.handle({ method: 'POST', path: '/auth/login', body: {}, ip: 'x', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    expect(r.status).toBe(415)
    let last = 0
    for (let i = 0; i < 11; i++) last = (await t.call('POST', '/auth/login', { email: 'z@x.co', password: 'nope12345' }, '9.9.9.9')).status
    expect(last).toBe(429)
  })
})
