import { describe, expect, it } from 'vitest'
import { decryptBackup, encryptBackup, passphraseHint, readBackupFile, WrongPassphrase } from '../backup'

describe('encrypted backup', () => {
  const data = { accounts: [{ id: 'a', name: 'Everyday' }], note: { text: 'Bills lent Everyday 25' } }

  it('round-trips with the right passphrase and hides the content', async () => {
    const file = await encryptBackup(data, 'correct horse battery')
    const text = JSON.stringify(file)
    expect(text).not.toContain('Everyday')
    const read = readBackupFile(text)
    expect(read.kind).toBe('encrypted')
    if (read.kind !== 'encrypted') return
    expect(await decryptBackup(read.file, 'correct horse battery')).toEqual(data)
  })

  it('refuses the wrong passphrase', async () => {
    const file = await encryptBackup(data, 'correct horse battery')
    await expect(decryptBackup(file, 'wrong horse battery')).rejects.toBeInstanceOf(WrongPassphrase)
  })

  it('uses a fresh salt and iv each time', async () => {
    const a = await encryptBackup(data, 'same passphrase here')
    const b = await encryptBackup(data, 'same passphrase here')
    expect(a.enc.salt).not.toBe(b.enc.salt)
    expect(a.data).not.toBe(b.data)
  })

  it('still reads older plain backups and rejects other files', () => {
    expect(readBackupFile(JSON.stringify({ app: 'kashalo', version: 1, accounts: [] })).kind).toBe('plain')
    expect(() => readBackupFile('{"hello":1}')).toThrow(/isn’t a Kashalo backup/)
    expect(() => readBackupFile('not json')).toThrow()
  })

  it('asks for a longer passphrase', () => {
    expect(passphraseHint('short').ok).toBe(false)
    expect(passphraseHint('three little words').ok).toBe(true)
  })
})
