import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface User {
  id: string
  name: string
  email: string
  /** scrypt hash; none for Google-only accounts. */
  pass?: string
  verified: boolean
  /** Google account id (the token's `sub`). */
  google?: string
  createdAt: string
  refCode: string
  /** Who invited them (a user id). */
  referredBy?: string
}

export interface DbShape {
  users: Record<string, User>
  /** sha256(token) → session */
  sessions: Record<string, { userId: string; expires: number }>
  /** "purpose:who" → code */
  codes: Record<string, { hash: string; expires: number; tries: number; newEmail?: string }>
  /** Each account's app data, as the app saved it. */
  blobs: Record<string, { data: unknown; updatedAt: string }>
}

/** A JSON file, read once and written whole (to a temp file, then renamed, so a crash can't leave half a file). */
export class Store {
  data: DbShape
  private timer: ReturnType<typeof setTimeout> | null = null
  private file: string
  constructor(file: string) {
    this.file = file
    const empty: DbShape = { users: {}, sessions: {}, codes: {}, blobs: {} }
    this.data = existsSync(file) ? { ...empty, ...JSON.parse(readFileSync(file, 'utf8')) } : empty
  }
  save() {
    if (this.timer) return
    this.timer = setTimeout(() => this.flush(), 50)
  }
  flush() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 })
    renameSync(tmp, this.file)
  }
}
