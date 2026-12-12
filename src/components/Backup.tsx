import { SetGroup, SetRow } from './SetRows'
import { useRef, useState } from 'react'
import { Cloud, Download, Eye, EyeOff, FolderSync, HardDrive, Lock, RefreshCw, Upload } from 'lucide-react'
import { chooseBackupFolder, disableAutoBackup, enableAutoBackup, reconnectAutoBackup, runAutoBackup, useAutoBackup } from '../lib/autoBackup'
import { fsSupported, type FsDirHandle } from '../lib/fsAccess'
import { snapshot, useStore } from '../lib/store'
import { BACKUP_APP, decryptBackup, encryptBackup, lastBackupAt, markBackedUp, passphraseHint, readBackupFile, type EncryptedBackup } from '../lib/backup'
import { ago } from '../lib/rates'
import { prettyDate } from '../lib/format'
import { Field, FormFooter } from './forms'
import { Modal } from './ui'
import type { Data } from '../lib/store'

interface Payload {
  app: typeof BACKUP_APP
  version: 2
  data: Data
  settings: { currency: string; displayCurrency: string; rates: Record<string, number> }
}

function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function PassInput({ value, onChange, autoFocus, placeholder }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; placeholder?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="input-wrap">
      <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} placeholder={placeholder} />
      <button type="button" className="icon-btn input-eye" aria-label={show ? 'Hide passphrase' : 'Show passphrase'} onClick={() => setShow(!show)}>{show ? <EyeOff size={14} /> : <Eye size={14} />}</button>
    </div>
  )
}

function BackupSheet({ onDone }: { onDone: () => void }) {
  const s = useStore()
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [busy, setBusy] = useState(false)
  const hint = passphraseHint(p1)
  const match = p2.length > 0 && p1 === p2
  const ok = hint.ok && match && !busy
  const save = async () => {
    setBusy(true)
    try {
      const st = useStore.getState()
      const payload: Payload = { app: BACKUP_APP, version: 2, data: snapshot(st), settings: { currency: st.currency, displayCurrency: st.displayCurrency, rates: st.rates } }
      const file = await encryptBackup(payload, p1)
      download(`kashalo-backup-${new Date().toISOString().slice(0, 10)}.kashalo.json`, JSON.stringify(file))
      markBackedUp(file.createdAt)
      s.notify('Backup saved. Keep the passphrase somewhere safe.')
      onDone()
    } catch {
      s.notify('Could not make the backup on this browser.')
      setBusy(false)
    }
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ok) save() }}>
      <div className="callout small"><Lock size={14} /> <span>The file is locked on this device before it’s saved. Nobody can open it without the passphrase, and we can’t reset it for you.</span></div>
      <Field label="Passphrase" help={p1 ? hint.text : 'A few words together is easy to remember and hard to guess.'} error={p1 && !hint.ok ? hint.text : undefined}>
        <PassInput value={p1} onChange={setP1} autoFocus />
      </Field>
      <Field label="Type it again" error={p2 && !match ? 'These don’t match yet.' : undefined}>
        <PassInput value={p2} onChange={setP2} />
      </Field>
      <FormFooter
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!ok}><Download size={14} /> {busy ? 'Locking…' : 'Save backup'}</button>}
      />
    </form>
  )
}

/** After the folder is picked: the passphrase that locks every auto-backup file. */
function AutoBackupSheet({ dir, onDone }: { dir: FsDirHandle; onDone: () => void }) {
  const s = useStore()
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [busy, setBusy] = useState(false)
  const hint = passphraseHint(p1)
  const match = p2.length > 0 && p1 === p2
  const ok = hint.ok && match && !busy
  const save = async () => {
    setBusy(true)
    try {
      await enableAutoBackup(dir, p1)
      s.notify(`Auto-backup on. Today’s file is in ${dir.name}.`)
      onDone()
    } catch {
      s.notify('Couldn’t write to that folder.')
      setBusy(false)
    }
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (ok) void save() }}>
      <div className="callout small"><Lock size={14} /> <span>A locked backup goes into <b>{dir.name}</b> once a day, keeping the last 14. Restore opens them with this passphrase. It isn’t stored anywhere, so keep it safe.</span></div>
      <Field label="Passphrase" help={p1 ? hint.text : 'A few words together is easy to remember and hard to guess.'} error={p1 && !hint.ok ? hint.text : undefined}>
        <PassInput value={p1} onChange={setP1} autoFocus />
      </Field>
      <Field label="Type it again" error={p2 && !match ? 'These don’t match yet.' : undefined}>
        <PassInput value={p2} onChange={setP2} />
      </Field>
      <FormFooter
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!ok}><FolderSync size={14} /> {busy ? 'Locking…' : 'Turn on auto-backup'}</button>}
      />
    </form>
  )
}

/** The auto-backup row: off, on (with last run), or asking to reconnect after a reload. */
function AutoBackupRow({ onPicked }: { onPicked: (d: FsDirHandle) => void }) {
  const ab = useAutoBackup()
  const notify = useStore((s) => s.notify)
  const isDesktop = typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  if (!fsSupported()) {
    return (
      <SetRow off icon={<FolderSync size={16} />} title="Auto-backup to a folder" desc={isDesktop ? 'Coming in the next desktop update.' : 'Needs Chrome, Edge or Arc on a computer. Safari and Firefox can’t write to folders yet.'} />
    )
  }
  if (ab.status === 'off') {
    return (
      <SetRow icon={<FolderSync size={16} />} title="Auto-backup to a folder" desc="A locked copy once a day to a folder you pick, like iCloud Drive or Dropbox.">
        <button className="btn sm" onClick={async () => { const d = await chooseBackupFolder(); if (d) onPicked(d) }}><FolderSync size={14} /> Choose folder</button>
      </SetRow>
    )
  }
  return (
    <SetRow
      icon={<FolderSync size={16} />}
      title={<>Auto-backup to <b>{ab.folder}</b></>}
      desc={ab.status === 'reconnect' ? 'The browser needs your OK again to write to this folder.' : ab.error ?? (ab.last ? `Last one ${ago(ab.last)} · keeps 14 days` : 'Waiting for the first one')}
    >
      {ab.status === 'reconnect' ? (
        <button className="btn sm primary" onClick={() => void reconnectAutoBackup()}><RefreshCw size={14} /> Reconnect</button>
      ) : (
        <button className="btn sm" onClick={async () => { if (await runAutoBackup(true)) notify('Backed up to the folder') }}><Download size={14} /> Back up now</button>
      )}
      <button className="btn sm ghost" onClick={async () => { await disableAutoBackup(); notify('Auto-backup off. Files already saved stay in the folder.') }}>Turn off</button>
    </SetRow>
  )
}

function RestoreSheet({ file, onDone }: { file: EncryptedBackup; onDone: () => void }) {
  const s = useStore()
  const [p, setP] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = async () => {
    setBusy(true)
    setError('')
    try {
      const d = await decryptBackup<Payload>(file, p)
      restore(d)
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open it.')
      setBusy(false)
    }
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (p && !busy) open() }}>
      <div className="small muted">Backup from {prettyDate(file.createdAt.slice(0, 10))}. Restoring replaces what’s on this device; you can undo straight after.</div>
      <Field label="Passphrase" error={error || undefined}>
        <PassInput value={p} onChange={(v) => { setP(v); setError('') }} autoFocus />
      </Field>
      <FormFooter
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!p || busy}><Upload size={14} /> {busy ? 'Opening…' : 'Restore'}</button>}
      />
    </form>
  )
  function restore(d: Payload) {
    if (d?.app !== BACKUP_APP || !d.data) throw new Error('That backup is empty or damaged.')
    s.replaceData({ ...d.data, statement: d.data.statement ?? null, currency: d.settings.currency, rates: { ...s.rates, ...d.settings.rates } })
    useStore.getState().setDisplayCurrency(d.settings.displayCurrency)
    s.notify(`Restored ${d.data.accounts.length} accounts and ${d.data.transactions.length} entries`, true)
  }
}

/** Backup and sync. Beta: everything lives on this device by design, so the only copy off it is one you make. */
export function BackupGroup() {
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [sheet, setSheet] = useState<null | { kind: 'backup' } | { kind: 'restore'; file: EncryptedBackup } | { kind: 'auto'; dir: FsDirHandle }>(null)
  const last = lastBackupAt()

  const pick = async (f: File) => {
    try {
      const r = readBackupFile(await f.text())
      if (r.kind === 'encrypted') return setSheet({ kind: 'restore', file: r.file })
      // Older, unlocked backups from before encryption.
      const d = r.data as Partial<Data>
      s.replaceData({ accounts: d.accounts ?? [], transactions: d.transactions ?? [], loans: d.loans ?? [], settlements: d.settlements ?? [], ...(d.note ? { note: d.note } : {}), statement: null })
      s.notify('Backup restored', true)
    } catch (err) {
      s.notify(err instanceof Error ? err.message : 'Could not read that file')
    }
  }

  return (
    <>
      <SetGroup title="Backup and sync" extra={<span className="badge bb-beta">Beta</span>}>
        <SetRow icon={<HardDrive size={16} />} title="Stored on this device" desc="Nothing is sent to a server, so the only copy elsewhere is one you make." />
        <SetRow icon={<Lock size={16} />} title="Encrypted backup file" desc={`${last ? `Last backup ${ago(last)}` : 'No backup yet'} · locked with your passphrase`}>
          <button className="btn sm" onClick={() => setSheet({ kind: 'backup' })}><Download size={14} /> Back up</button>
          <button className="btn sm" onClick={() => fileRef.current?.click()}><Upload size={14} /> Restore</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = '' }} />
        </SetRow>
        <AutoBackupRow onPicked={(dir) => setSheet({ kind: 'auto', dir })} />
        <SetRow off icon={<Cloud size={16} />} title="Sync across devices" desc="End-to-end encrypted, so only your devices can read it.">
          <span className="badge">Coming soon</span>
        </SetRow>
      </SetGroup>

      {sheet?.kind === 'backup' && <Modal title="Back up your data" sub="Saves a locked file you keep." onClose={() => setSheet(null)}><BackupSheet onDone={() => setSheet(null)} /></Modal>}
      {sheet?.kind === 'auto' && <Modal title="Turn on auto-backup" sub="Choose the passphrase that locks the files." onClose={() => setSheet(null)}><AutoBackupSheet dir={sheet.dir} onDone={() => setSheet(null)} /></Modal>}
      {sheet?.kind === 'restore' && <Modal title="Restore a backup" sub="Unlock it with the passphrase you chose." onClose={() => setSheet(null)}><RestoreSheet file={sheet.file} onDone={() => setSheet(null)} /></Modal>}
    </>
  )
}
