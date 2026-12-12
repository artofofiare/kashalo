import { useChat } from './chat'
import { useStore } from '../lib/store'
import { attachmentNote, describeFile } from '../lib/attachments'
import { detectStatementAccount } from '../lib/banks'
import { readStatementFile } from '../lib/statementFiles'

/**
 * Sends a message to Kash with any attached files. CSV, text and PDF statements are loaded through the
 * statement import (matched to an account by file name) so Kash can check them; other files are
 * only named to Kash. File contents are never sent to an online model.
 */
export async function sendWithFiles(text: string, files: File[], opts: { newChat?: boolean } = {}) {
  const store = useStore.getState()
  const chat = useChat.getState()
  const infos = files.map(describeFile)
  const loaded: { name: string; account: string; lines: number }[] = []
  const unknown: string[] = []
  for (const [i, f] of files.entries()) {
    if (infos[i].kind !== 'statement') continue
    let text = ''
    try { text = (await readStatementFile(f)).text } catch { continue }
    // Matched by last 4 digits, account name or bank in the file name and header. No match: Kash asks which bank.
    const acc = detectStatementAccount(f.name, text, store.accounts, store.banks)
    if (!acc) { unknown.push(f.name); continue }
    try {
      const st = store.loadStatement(acc.id, f.name, text)
      loaded.push({ name: f.name, account: acc.name, lines: st.rows.length })
    } catch {
      /* unreadable file: still named below */
    }
  }
  const body = text.trim() || (loaded.length ? 'Check the statement I attached.' : files.length ? 'I attached a file.' : '')
  if (!body) return
  const ask = unknown.length ? `[Couldn’t tell which bank or account ${unknown.join(', ')} is from. Ask me which bank.]` : ''
  const message = [body, attachmentNote(infos, loaded), ask].filter(Boolean).join('\n\n')
  if (opts.newChat) chat.newChat()
  await chat.send(message)
}
