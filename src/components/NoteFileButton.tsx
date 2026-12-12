import { FileText, Link2, Link2Off, RefreshCw, FilePlus2 } from 'lucide-react'
import { usePopover } from './usePopover'
import { useStore } from '../lib/store'
import { fsSupported } from '../lib/fsAccess'
import { createNoteFile, linkExistingNoteFile, reconnectNoteFile, syncNoteFile, unlinkNoteFile, useNoteFile } from '../lib/noteFile'
import { ago } from '../lib/rates'

/** "Link to a file": keeps the shared note in step with a .md / .txt file other apps can read and edit. */
export function NoteFileButton() {
  const f = useNoteFile()
  const notify = useStore((s) => s.notify)
  const pop = usePopover<HTMLSpanElement>()
  const supported = fsSupported()

  const label = f.status === 'linked' ? f.name : f.status === 'reconnect' ? `Reconnect ${f.name}` : 'Link to a file'
  return (
    <span className="acc-menu" ref={pop.ref}>
      <button
        className={`btn sm ${f.status === 'linked' ? 'note-file-on' : ''} ${f.status === 'reconnect' || f.status === 'error' ? 'note-file-warn' : ''}`}
        aria-haspopup="menu"
        aria-expanded={pop.open}
        title={f.status === 'linked' ? `Synced with ${f.name}${f.syncedAt ? ` · ${ago(f.syncedAt)}` : ''}` : 'Keep this note in step with a file on your computer'}
        onClick={() => (f.status === 'reconnect' ? void reconnectNoteFile() : pop.setOpen(!pop.open))}
      >
        {f.status === 'linked' ? <FileText size={14} /> : f.status === 'reconnect' ? <RefreshCw size={14} /> : <Link2 size={14} />} {label}
      </button>
      {pop.open && (
        <div className="menu-pop note-file-pop" role="menu">
          {!supported ? (
            <div className="menu-note">Linking a file needs Chrome, Edge or Arc on a computer. Safari and Firefox don’t allow it yet.</div>
          ) : f.status === 'off' || f.status === 'error' ? (
            <>
              <div className="menu-note">Pick a .md or .txt file in a folder other apps or an AI agent can reach, like iCloud Drive or your Obsidian vault. Edits on either side show up on the other within seconds.</div>
              {f.error && <div className="menu-note warn">{f.error}</div>}
              <button role="menuitem" onClick={async () => { pop.setOpen(false); if (await createNoteFile()) notify('Note saved to a file and linked') }}><FilePlus2 size={13} /> Save the note as a new file</button>
              <button role="menuitem" onClick={async () => { pop.setOpen(false); if (await linkExistingNoteFile()) notify('Linked. The file’s text is now the note.', true) }}><Link2 size={13} /> Link an existing file</button>
            </>
          ) : (
            <>
              <div className="menu-note">Synced with <b>{f.name}</b>{f.syncedAt ? ` · checked ${ago(f.syncedAt)}` : ''}.</div>
              <button role="menuitem" onClick={() => { pop.setOpen(false); void syncNoteFile() }}><RefreshCw size={13} /> Sync now</button>
              <div className="menu-sep" />
              <button role="menuitem" className="danger" onClick={async () => { pop.setOpen(false); await unlinkNoteFile(); notify('Unlinked. The file stays where it is.') }}><Link2Off size={13} /> Unlink</button>
            </>
          )}
        </div>
      )}
    </span>
  )
}
