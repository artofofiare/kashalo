import type { Account } from './types'

export interface AttachmentInfo {
  name: string
  size: number
  /** CSV/TSV/TXT exports are read as bank statements; anything else is only mentioned to Kash by name. */
  kind: 'statement' | 'file'
}

export function describeFile(f: { name: string; size: number; type?: string }): AttachmentInfo {
  const statement = /\.(csv|tsv|txt)$/i.test(f.name) || /^text\/(csv|tab-separated-values|plain)$/.test(f.type ?? '')
  return { name: f.name, size: f.size, kind: statement ? 'statement' : 'file' }
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Which account a statement file belongs to, from its name (e.g. "chase-everyday-dec.csv"). */
export function guessAccount(fileName: string, accounts: Account[]): Account | undefined {
  const name = fileName.toLowerCase().replace(/[_\-.]+/g, ' ')
  const live = accounts.filter((a) => !a.archived)
  const words = (a: Account) => [a.name, ...(a.aliases ?? [])].map((w) => w.toLowerCase()).filter(Boolean)
  return live.find((a) => words(a).some((w) => name.includes(w))) ?? live.find((a) => a.institution && name.includes(a.institution.toLowerCase()))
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
