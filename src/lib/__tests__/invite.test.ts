import { describe, expect, it } from 'vitest'
import { inviteLink, newRefCode, shareUrl } from '../invite'

describe('invite links', () => {
  it('makes a 6-character code without look-alike characters', () => {
    const c = newRefCode()
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect(newRefCode(() => 0)).toBe('AAAAAA')
  })
  it('puts the code on the app link', () => {
    expect(inviteLink('K7PX2Q', 'https://example.app')).toBe('https://example.app/?ref=K7PX2Q')
  })
  it('builds each network’s share address with the link encoded', () => {
    const link = 'https://example.app/?ref=K7PX2Q'
    const enc = encodeURIComponent(link)
    expect(shareUrl('x', link, 'Hi')).toBe(`https://x.com/intent/post?text=Hi&url=${enc}`)
    expect(shareUrl('whatsapp', link, 'Hi')).toBe(`https://wa.me/?text=${encodeURIComponent(`Hi ${link}`)}`)
    expect(shareUrl('linkedin', link)).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=${enc}`)
    expect(shareUrl('facebook', link)).toBe(`https://www.facebook.com/sharer/sharer.php?u=${enc}`)
    expect(shareUrl('telegram', link, 'Hi')).toBe(`https://t.me/share/url?url=${enc}&text=Hi`)
  })
})
