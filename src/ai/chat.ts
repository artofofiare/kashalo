import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { runAgent, type ActionRecord } from './providers'
import { useStore } from '../lib/store'
import { useAISettings, providerLabel } from './settings'
import { uid } from '../lib/format'
import { isCompact, useViewport } from '../lib/viewport'
import type { Page } from '../lib/types'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  actions?: ActionRecord[]
  error?: boolean
  model?: string
  undone?: boolean
  /** A page Kash pointed to while the chat was full screen; shown as a button instead of navigating away. */
  link?: Page
  at: number
}

export interface Chat {
  id: string
  /** From the first thing the person asked. */
  title: string
  messages: ChatMessage[]
  updatedAt: number
}

const titleFor = (messages: ChatMessage[]) => {
  const first = messages.find((m) => m.role === 'user')?.text.trim().replace(/\s+/g, ' ') ?? ''
  return first.length > 48 ? first.slice(0, 47).trimEnd() + '…' : first || 'New chat'
}

/** Put a chat's messages back into the list, newest first; empty chats are not kept. */
export function upsertChat(chats: Chat[], id: string, messages: ChatMessage[]): Chat[] {
  const rest = chats.filter((c) => c.id !== id)
  if (!messages.length) return rest
  const updatedAt = messages[messages.length - 1]?.at ?? Date.now()
  return [{ id, title: titleFor(messages), messages, updatedAt }, ...rest].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50)
}

/** Version 1 kept one conversation in `messages`; version 2 keeps a list of chats. Nothing is dropped. */
export function migrateChat(persisted: unknown, version: number) {
  const old = (persisted ?? {}) as { messages?: ChatMessage[]; open?: boolean; chats?: Chat[]; currentId?: string }
  if (version >= 2) return old
  const messages = old.messages ?? []
  const currentId = uid('c')
  return { open: old.open ?? true, messages, currentId, chats: upsertChat([], currentId, messages) }
}

interface ChatState {
  open: boolean
  /** The open chat's messages. */
  messages: ChatMessage[]
  chats: Chat[]
  currentId: string
  newChat: () => void
  openChat: (id: string) => void
  deleteChat: (id: string) => void
  busy: boolean
  live: ActionRecord[]
  draft: string
  /** Phones and tablets: Kash open over the page. Never saved, so a reload starts on the page. */
  sheet: boolean
  setOpen: (o: boolean) => void
  toggle: () => void
  setDraft: (d: string) => void
  send: (text: string) => Promise<void>
  stop: () => void
  undoMessage: (id: string) => void
  clear: () => void
}

let controller: AbortController | null = null

export const useChat = create<ChatState>()(
  persist(
    (set, get) => ({
      open: true,
      messages: [],
      chats: [],
      currentId: uid('c'),
      busy: false,
      live: [],
      draft: '',
      sheet: false,
      setOpen: (open) => set({ open, sheet: open }),
      toggle: () => set((s) => {
        const on = isCompact() ? !s.sheet : !s.open
        return { open: on, sheet: on }
      }),
      setDraft: (draft) => set({ draft }),
      stop: () => controller?.abort(),
      newChat: () => {
        if (get().busy) get().stop()
        set({ messages: [], currentId: uid('c'), live: [], draft: '' })
      },
      clear: () => get().newChat(),
      openChat: (id) => {
        const c = get().chats.find((x) => x.id === id)
        if (!c || id === get().currentId) return
        if (get().busy) get().stop()
        set({ currentId: id, messages: c.messages, live: [] })
      },
      deleteChat: (id) => {
        set((s) => ({ chats: s.chats.filter((c) => c.id !== id) }))
        if (id === get().currentId) get().newChat()
      },

      send: async (raw) => {
        const text = raw.trim()
        if (!text || get().busy) return
        const user: ChatMessage = { id: uid('m'), role: 'user', text, at: Date.now() }
        const chatId = get().currentId
        // Add to the chat this send started in, even if the person has switched chats since.
        const append = (m: ChatMessage, cap = Infinity) =>
          set((s) => {
            const base = s.currentId === chatId ? s.messages : s.chats.find((c) => c.id === chatId)?.messages ?? []
            const next = [...base, m].slice(-cap)
            return { chats: upsertChat(s.chats, chatId, next), ...(s.currentId === chatId ? { messages: next } : {}) }
          })
        append(user)
        set({ busy: true, live: [], open: true, sheet: useStore.getState().page !== 'new', draft: '' })
        controller = new AbortController()
        const history = get()
          .messages.filter((m) => !m.error)
          .slice(-14)
          .map((m) => ({ role: m.role, text: m.text }))
        const model = providerLabel(useAISettings.getState())
        // Full screen, Kash's page hops become a link so the conversation stays put.
        let link: Page | undefined
        const go = (p: Page) => {
          if (useStore.getState().page === 'new') link = p
          else useStore.getState().setPage(p)
        }
        try {
          const res = await runAgent(history, {
            signal: controller.signal,
            onAction: (a, outcome) => {
              set((s) => ({ live: [...s.live, a] }))
              if (outcome?.navigateTo) go(outcome.navigateTo)
            },
          })
          if (res.navigateTo) go(res.navigateTo as Page)
          const msg: ChatMessage = { id: uid('m'), role: 'assistant', text: res.text, actions: res.actions, model, link, at: Date.now() }
          append(msg, 60)
        } catch (e) {
          const aborted = e instanceof Error && (e.name === 'AbortError' || /abort/i.test(e.message))
          const msg: ChatMessage = {
            id: uid('m'),
            role: 'assistant',
            text: aborted ? 'Stopped.' : e instanceof Error ? e.message : String(e),
            error: !aborted,
            actions: get().live,
            model,
            at: Date.now(),
          }
          append(msg)
        } finally {
          controller = null
          set({ busy: false, live: [] })
        }
      },

      undoMessage: (id) => {
        const m = get().messages.find((x) => x.id === id)
        if (!m || m.undone) return
        const n = (m.actions ?? []).filter((a) => a.mutated).length
        const store = useStore.getState()
        for (let i = 0; i < n; i++) store.undo()
        set((s) => {
          const messages = s.messages.map((x) => (x.id === id ? { ...x, undone: true } : x))
          return { messages, chats: upsertChat(s.chats, s.currentId, messages) }
        })
      },
    }),
    {
      name: 'kashalo:chat:v1',
      version: 2,
      migrate: migrateChat as never,
      partialize: (s) => ({ messages: s.messages, open: s.open, chats: s.chats, currentId: s.currentId }),
    },
  ),
)

/** Whether Kash is on screen: the docked panel on desktop, the sheet or drawer on smaller screens. */
export function useKashShown() {
  const vp = useViewport()
  return useChat((c) => (vp === 'desktop' ? c.open : c.sheet))
}
