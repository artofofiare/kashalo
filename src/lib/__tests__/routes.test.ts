import { describe, expect, it } from 'vitest'
import { pageOf, pathOf } from '../routes'

describe('routes', () => {
  it('maps pages to hashes and back', () => {
    expect(pathOf('overview')).toBe('#/home')
    expect(pageOf('#/home')).toBe('overview')
    expect(pageOf('#/plan')).toBe('plan')
    expect(pageOf('#/Accounts')).toBe('accounts')
  })
  it('ignores unknown or empty hashes', () => {
    expect(pageOf('')).toBeNull()
    expect(pageOf('#/nope')).toBeNull()
  })
})
