/**
 * Encrypted backups. Kashalo keeps everything on this device by design: no server, no account
 * needed. A backup is one file you keep yourself, locked with a passphrase you choose.
 *
 * The passphrase never leaves the device and is never stored. It is stretched with PBKDF2
 * (SHA-256, 310,000 rounds, random salt) into an AES-GCM 256 key, all through WebCrypto.
 * Lose the passphrase and the file can't be opened, by anyone, us included.
 */

export const BACKUP_APP = 'kashalo'
const ITER = 310_000

export interface EncryptedBackup {
  app: typeof BACKUP_APP
  kind: 'encrypted-backup'
  version: 2
  createdAt: string
  enc: { alg: 'AES-GCM'; kdf: 'PBKDF2-SHA256'; iter: number; salt: string; iv: string }
  data: string
}

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function keyFrom(passphrase: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** How strong a passphrase is, in plain words. Long beats clever. */
export function passphraseHint(p: string): { ok: boolean; text: string } {
  if (p.length < 10) return { ok: false, text: 'Use at least 10 characters. A few words together works well.' }
  if (new Set(p).size < 5) return { ok: false, text: 'Mix it up a bit more.' }
  return { ok: true, text: p.length >= 16 ? 'Strong.' : 'Good. Longer is stronger.' }
}

export async function encryptBackup(payload: unknown, passphrase: string, now = new Date()): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await keyFrom(passphrase, salt, ITER)
  const plain = new TextEncoder().encode(JSON.stringify(payload))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain)
  return { app: BACKUP_APP, kind: 'encrypted-backup', version: 2, createdAt: now.toISOString(), enc: { alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv) }, data: b64(cipher) }
}

/** A backup locked with a key made earlier from the passphrase (auto-backup keeps the key, never the passphrase). */
export async function encryptWithKey(payload: unknown, key: CryptoKey, salt: Uint8Array, iter = ITER, now = new Date()): Promise<EncryptedBackup> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify(payload))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain)
  return { app: BACKUP_APP, kind: 'encrypted-backup', version: 2, createdAt: now.toISOString(), enc: { alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv) }, data: b64(cipher) }
}

export const BACKUP_ITER = ITER

export class WrongPassphrase extends Error {
  constructor() { super('That passphrase doesn’t open this backup.') }
}

export async function decryptBackup<T = unknown>(file: EncryptedBackup, passphrase: string): Promise<T> {
  const key = await keyFrom(passphrase, unb64(file.enc.salt), file.enc.iter)
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.enc.iv) as BufferSource }, key, unb64(file.data) as BufferSource)
    return JSON.parse(new TextDecoder().decode(plain)) as T
  } catch {
    throw new WrongPassphrase()
  }
}

/** What a picked file is: an encrypted backup, an older plain one, or not ours. */
export function readBackupFile(text: string): { kind: 'encrypted'; file: EncryptedBackup } | { kind: 'plain'; data: Record<string, unknown> } {
  let d: Record<string, unknown>
  try { d = JSON.parse(text) } catch { throw new Error('That file isn’t a Kashalo backup.') }
  if (d?.app !== BACKUP_APP) throw new Error('That file isn’t a Kashalo backup.')
  if (d.kind === 'encrypted-backup') return { kind: 'encrypted', file: d as unknown as EncryptedBackup }
  return { kind: 'plain', data: d }
}

const LAST = 'kashalo:backup:last'
export const lastBackupAt = () => localStorage.getItem(LAST)
export const markBackedUp = (iso = new Date().toISOString()) => localStorage.setItem(LAST, iso)
