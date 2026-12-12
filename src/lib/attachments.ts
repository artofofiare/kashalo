import type { Account } from './types'
import { detectStatementAccount } from './banks'

export interface AttachmentInfo {
  name: string
  size: number
  /** CSV/TSV/TXT exports and PDF statements are read as bank statements; anything else is only mentioned to Kash by name. */
  kind: 'statement' | 'file'
}

export function describeFile(f: { name: string; size: number; type?: string }): AttachmentInfo {
  const statement = /\.(csv|tsv|txt|pdf)$/i.test(f.name) || /^(text\/(csv|tab-separated-values|plain)|application\/pdf)$/.test(f.type ?? '')
  return { name: f.name, size: f.size, kind: statement ? 'statement' : 'file' }
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Which account a statement file belongs to, from its name (e.g. "chase-everyday-dec.csv"). */
export function guessAccount(fileName: string, accounts: Account[]): Account | undefined {
  return detectStatementAccount(fileName, '', accounts)
}

/** The line added to a message so Kash knows what was attached. File contents are never sent. */
export function attachmentNote(files: AttachmentInfo[], loaded: { name: string; account: string; lines: number }[] = []) {
  if (!files.length) return ''
  const parts = files.map((f) => {
    const l = loaded.find((x) => x.name === f.name)
    return l ? `${f.name} (${formatSize(f.size)}, loaded as the ${l.account} statement, ${l.lines} lines)` : `${f.name} (${formatSize(f.size)})`
  })
  return `[Attached: ${parts.join('; ')}]`
}
