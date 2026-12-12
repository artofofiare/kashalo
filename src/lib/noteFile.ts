import { useEffect } from 'react'
import { create } from 'zustand'
import { useStore } from './store'
import { canUse, fsSupported, idbDel, idbGet, idbSet, isAbort, picker, writeText, type FsFileHandle } from './fsAccess'

/**
 * Links the shared note to a plain-text file on this computer, both ways. Put the file in a
 * folder other apps (Obsidian, iCloud Drive, Dropbox) or an AI agent can reach: edits made there
 * show up here within seconds, and lines typed here are written back.
 */

const KEY = 'note-file'
const TYPES = [{ description: 'Text note', accept: { 'text/plain': ['.txt', '.md'] } }]

type Status = 'off' | 'linked' | 'reconnect' | 'error'
interface NoteFileState {
  status: Status
  name: string
  syncedAt: string | null
  error: string | null
}
export const useNoteFile = create<NoteFileState>(() => ({ status: 'off', name: '', syncedAt: null, error: null }))

let handle: FsFileHandle | null = null
/** What the file held the last time we read or wrote it, and when it changed. */
let lastText: string | null = null
let lastModified = 0
let writing = false

const set = (p: Partial<NoteFileState>) => useNoteFile.setState(p)

async function readFile(): Promise<{ text: string; modified: number } | null> {
  if (!handle) return null
  const f = await handle.getFile()
  return { text: await f.text(), modified: f.lastModified }
}

/** Pull outside edits in, or push our text out. Outside edits win when the file changed since we last looked. */
export async function syncNoteFile() {
  if (!handle || writing || useNoteFile.getState().status !== 'linked') return
  try {
    const f = await readFile()
    if (!f) return
    const note = useStore.getState().note.text
    if (f.modified !== lastModified && f.text !== lastText) {
      lastText = f.text
      lastModified = f.modified
      if (f.text !== note) {
        useStore.getState().checkpoint()
        useStore.getState().setNoteText(f.text)
        useStore.getState().notify(`Note updated from ${handle.name}`, true)
      }
    } else if (note !== lastText) {
      writing = true
      await writeText(handle, note)
      const after = await handle.getFile()
      lastText = note
      lastModified = after.lastModified
      writing = false
    }
    set({ syncedAt: new Date().toISOString(), error: null })
  } catch (e) {
    writing = false
    if ((e as Error)?.name === 'NotAllowedError') set({ status: 'reconnect' })
    else if ((e as Error)?.name === 'NotFoundError') set({ status: 'error', error: `${handle.name} was moved or deleted. Link it again.` })
    else set({ status: 'error', error: 'Couldn’t reach the note file.' })
  }
}

async function adopt(h: FsFileHandle, prefer: 'file' | 'note') {
  handle = h
  await idbSet(KEY, h)
  const f = await readFile()
  const note = useStore.getState().note.text
  if (prefer === 'file' && f && f.text.trim()) {
    useStore.getState().checkpoint()
    useStore.getState().setNoteText(f.text)
    lastText = f.text
    lastModified = f.modified
  } else {
    await writeText(h, note)
    lastText = note
    lastModified = (await h.getFile()).lastModified
  }
  set({ status: 'linked', name: h.name, syncedAt: new Date().toISOString(), error: null })
}

/** Link an existing .txt / .md file; its text replaces the note (you can undo). */
export async function linkExistingNoteFile() {
  try {
    const [h] = (await picker().showOpenFilePicker?.({ id: 'kashalo-note', types: TYPES })) ?? []
    if (!h || !(await canUse(h, true))) return false
    await adopt(h, 'file')
    return true
  } catch (e) {
    if (!isAbort(e)) set({ status: 'error', error: 'Couldn’t link that file.' })
    return false
  }
}

/** Save the note as a new file and keep it in step. */
export async function createNoteFile() {
  try {
    const h = await picker().showSaveFilePicker?.({ id: 'kashalo-note', suggestedName: 'kashalo-note.md', types: TYPES })
    if (!h) return false
    await adopt(h, 'note')
    return true
  } catch (e) {
    if (!isAbort(e)) set({ status: 'error', error: 'Couldn’t create the file.' })
    return false
  }
}

/** After a reload the browser may ask again before we touch the file. Needs a click. */
export async function reconnectNoteFile() {
  if (!handle) return
  if (await canUse(handle, true)) {
    set({ status: 'linked', error: null })
    lastModified = 0
    lastText = null
    await syncNoteFile()
  }
}

export async function unlinkNoteFile() {
  handle = null
  lastText = null
  lastModified = 0
  await idbDel(KEY)
  set({ status: 'off', name: '', syncedAt: null, error: null })
}

/** Starts syncing on load: every few seconds, when the window gets focus, and soon after you type. */
export function useNoteFileSync() {
  useEffect(() => {
    if (!fsSupported()) return
    let stop = false
    void (async () => {
      const h = await idbGet<FsFileHandle>(KEY).catch(() => undefined)
      if (!h || stop) return
      handle = h
      const ok = await canUse(h)
      set({ status: ok ? 'linked' : 'reconnect', name: h.name })
      // First look after a reload: the file is the source of truth for anything changed while we were away.
      if (ok) { lastModified = 0; lastText = null; await syncNoteFile() }
    })()
    const tick = setInterval(() => void syncNoteFile(), 4000)
    const onFocus = () => void syncNoteFile()
    window.addEventListener('focus', onFocus)
    let t: ReturnType<typeof setTimeout> | undefined
    const unsub = useStore.subscribe((s, prev) => {
      if (s.note.text === prev.note.text) return
      clearTimeout(t)
      t = setTimeout(() => void syncNoteFile(), 700)
    })
    return () => { stop = true; clearInterval(tick); window.removeEventListener('focus', onFocus); unsub(); clearTimeout(t) }
  }, [])
}
