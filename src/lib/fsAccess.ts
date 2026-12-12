/**
 * Small helpers for the File System Access API (Chrome, Edge, Opera, Arc): pick a file or folder
 * once, keep the handle in IndexedDB, and ask again for permission when the browser needs it.
 * Safari and Firefox don't offer it yet; callers check `fsSupported()` and say so.
 */

export interface FsWritable { write(data: string | Blob): Promise<void>; close(): Promise<void> }
export interface FsFileHandle { kind: 'file'; name: string; getFile(): Promise<File>; createWritable(): Promise<FsWritable> }
export interface FsDirHandle {
  kind: 'directory'
  name: string
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FsFileHandle>
  removeEntry(name: string): Promise<void>
  values(): AsyncIterable<FsFileHandle | FsDirHandle>
}
type Perm = 'granted' | 'denied' | 'prompt'
interface Permissioned { queryPermission?(o: { mode: 'read' | 'readwrite' }): Promise<Perm>; requestPermission?(o: { mode: 'read' | 'readwrite' }): Promise<Perm> }

type Picker = {
  showDirectoryPicker?: (o?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FsDirHandle>
  showOpenFilePicker?: (o?: { id?: string; types?: { description: string; accept: Record<string, string[]> }[]; multiple?: boolean }) => Promise<FsFileHandle[]>
  showSaveFilePicker?: (o?: { id?: string; suggestedName?: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FsFileHandle>
}
export const picker = () => (typeof window === 'undefined' ? {} : (window as unknown as Picker))
export const fsSupported = () => typeof picker().showDirectoryPicker === 'function' && typeof picker().showSaveFilePicker === 'function'

/** The person closed the picker: not an error worth showing. */
export const isAbort = (e: unknown) => (e as Error)?.name === 'AbortError'

/* ---- IndexedDB, just enough to keep handles and keys (both survive structured clone) ---- */

const DB = 'kashalo-files'
const STORE = 'kv'
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((res, rej) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
}
export const idbGet = <T>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
export const idbSet = (key: string, value: unknown) => tx('readwrite', (s) => s.put(value, key)).then(() => undefined)
export const idbDel = (key: string) => tx('readwrite', (s) => s.delete(key)).then(() => undefined)

/** Whether we may use the handle now. With `ask`, prompts (needs a click to have just happened). */
export async function canUse(handle: unknown, ask = false, mode: 'read' | 'readwrite' = 'readwrite'): Promise<boolean> {
  const h = handle as Permissioned
  if (!h?.queryPermission) return true
  if ((await h.queryPermission({ mode })) === 'granted') return true
  if (!ask || !h.requestPermission) return false
  return (await h.requestPermission({ mode })) === 'granted'
}

export async function writeText(handle: FsFileHandle, text: string) {
  const w = await handle.createWritable()
  await w.write(text)
  await w.close()
}
