import { useChat } from './chat'
import { useStore } from '../lib/store'
import { attachmentNote, describeFile, guessAccount } from '../lib/attachments'

/**
 * Sends a message to Kash with any attached files. CSV/text statements are loaded through the
 * statement import (matched to an account by file name) so Kash can check them; other files are
 * only named to Kash. File contents are never sent to an online model.
 */
export async function sendWithFiles(text: string, files: File[], opts: { newChat?: boolean } = {}) {
  const store = useStore.getState()
  const chat = useChat.getState()
  const infos = files.map(describeFile)
  const loaded: { name: string; account: string; lines: number }[] = []
  for (const [i, f] of files.entries()) {
    if (infos[i].kind !== 'statement') continue
    const acc = guessAccount(f.name, store.accounts) ?? store.accounts.find((a) => !a.archived)
    if (!acc) continue
    try {
      const st = store.loadStatement(acc.id, f.name, await f.text())
      loaded.push({ name: f.name, account: acc.name, lines: st.rows.length })
    } catch {
      /* unreadable file: still named below */
    }
  }
  const body = text.trim() || (loaded.length ? 'Check the statement I attached.' : files.length ? 'I attached a file.' : '')
  if (!body) return
  const message = [body, attachmentNote(infos, loaded)].filter(Boolean).join('\n\n')
  if (opts.newChat) chat.newChat()
  await chat.send(message)
}
