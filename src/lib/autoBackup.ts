import { useEffect } from 'react'
import { create } from 'zustand'
import { snapshot, useStore } from './store'
import { BACKUP_APP, BACKUP_ITER, encryptWithKey, keyFrom, markBackedUp } from './backup'
import { canUse, fsSupported, idbDel, idbGet, idbSet, isAbort, picker, writeText, type FsDirHandle, type FsFileHandle } from './fsAccess'

/**
 * Auto-backup to a folder you pick (iCloud Drive, Dropbox, an external drive). Once a day, a
 * locked backup file is written there and the oldest are pruned, keeping two weeks.
 *
 * Files are locked exactly like a manual backup, so Restore opens them with your passphrase.
 * The passphrase itself is never kept: only an AES key made from it, which this browser can use
 * but can't read out.
 */

const KEY = 'auto-backup'
const LAST = 'kashalo:autobackup:last'
const KEEP = 14
const PREFIX = 'kashalo-auto-'

interface Saved { dir: FsDirHandle; key: CryptoKey; salt: Uint8Array; iter: number }
type Status = 'off' | 'on' | 'reconnect' | 'error'
export const useAutoBackup = create<{ status: Status; folder: string; last: string | null; error: string | null }>(() => ({
  status: 'off',
  folder: '',
  last: typeof localStorage === 'undefined' ? null : localStorage.getItem(LAST),
  error: null,
}))
const set = (p: Partial<ReturnType<typeof useAutoBackup.getState>>) => useAutoBackup.setState(p)

let saved: Saved | null = null

export function backupPayload() {
  const st = useStore.getState()
  return { app: BACKUP_APP, version: 2 as const, data: snapshot(st), settings: { currency: st.currency, displayCurrency: st.displayCurrency, rates: st.rates } }
}

const today = () => new Date().toISOString().slice(0, 10)

/** Step 1, on a click: pick the folder. */
export async function chooseBackupFolder(): Promise<FsDirHandle | null> {
  try {
    return (await picker().showDirectoryPicker?.({ id: 'kashalo-backups', mode: 'readwrite' })) ?? null
  } catch (e) {
    if (!isAbort(e)) set({ error: 'Couldn’t open that folder.' })
    return null
  }
}

/** Step 2: lock with the passphrase and write the first file now. */
export async function enableAutoBackup(dir: FsDirHandle, passphrase: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await keyFrom(passphrase, salt, BACKUP_ITER)
  saved = { dir, key, salt, iter: BACKUP_ITER }
  await idbSet(KEY, saved)
  set({ status: 'on', folder: dir.name, error: null })
  await runAutoBackup(true)
}

export async function disableAutoBackup() {
  saved = null
  await idbDel(KEY)
  set({ status: 'off', folder: '', error: null })
}

export async function reconnectAutoBackup() {
  if (saved && (await canUse(saved.dir, true))) {
    set({ status: 'on', error: null })
    await runAutoBackup()
  }
}

/** Writes today's file unless there already is one (or `force`). */
export async function runAutoBackup(force = false) {
  if (!saved) return false
  if (!force && localStorage.getItem(LAST)?.slice(0, 10) === today()) return false
  if (!(await canUse(saved.dir))) { set({ status: 'reconnect' }); return false }
  try {
    const file = await encryptWithKey(backupPayload(), saved.key, saved.salt, saved.iter)
    const fh = await saved.dir.getFileHandle(`${PREFIX}${today()}.kashalo.json`, { create: true })
    await writeText(fh, JSON.stringify(file))
    localStorage.setItem(LAST, file.createdAt)
    markBackedUp(file.createdAt)
    set({ last: file.createdAt, status: 'on', error: null })
    await prune(saved.dir)
    return true
  } catch (e) {
    set({ status: (e as Error)?.name === 'NotAllowedError' ? 'reconnect' : 'error', error: 'The last auto-backup didn’t save. Check the folder still exists.' })
    return false
  }
}

async function prune(dir: FsDirHandle) {
  const names: string[] = []
  for await (const h of dir.values()) if (h.kind === 'file' && (h as FsFileHandle).name.startsWith(PREFIX)) names.push(h.name)
  names.sort()
  for (const n of names.slice(0, Math.max(0, names.length - KEEP))) await dir.removeEntry(n).catch(() => undefined)
}

/** On start and every half hour: write today's backup if it's due. */
export function useAutoBackupLoop() {
  useEffect(() => {
    if (!fsSupported()) return
    void (async () => {
      const s = await idbGet<Saved>(KEY).catch(() => undefined)
      if (!s) return
      saved = s
      set({ folder: s.dir.name, status: (await canUse(s.dir)) ? 'on' : 'reconnect' })
      await runAutoBackup()
    })()
    const t = setInterval(() => void runAutoBackup(), 30 * 60 * 1000)
    return () => clearInterval(t)
  }, [])
}
