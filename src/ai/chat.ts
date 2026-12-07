import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { runAgent, type ActionRecord } from './providers'
import { useStore } from '../lib/store'
import { useAISettings, providerLabel } from './settings'
import { uid } from '../lib/format'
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

interface ChatState {
  open: boolean
  messages: ChatMessage[]
  busy: boolean
  live: ActionRecord[]
  draft: string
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
      busy: false,
      live: [],
      draft: '',
      setOpen: (open) => set({ open }),
      toggle: () => set((s) => ({ open: !s.open })),
      setDraft: (draft) => set({ draft }),
      stop: () => controller?.abort(),
      clear: () => set({ messages: [] }),

      send: async (raw) => {
        const text = raw.trim()
        if (!text || get().busy) return
        const user: ChatMessage = { id: uid('m'), role: 'user', text, at: Date.now() }
        set((s) => ({ messages: [...s.messages, user], busy: true, live: [], open: true, draft: '' }))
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
          set((s) => ({ messages: [...s.messages, msg].slice(-60) }))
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
          set((s) => ({ messages: [...s.messages, msg] }))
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
        set((s) => ({ messages: s.messages.map((x) => (x.id === id ? { ...x, undone: true } : x)) }))
      },
    }),
    { name: 'kashalo:chat:v1', partialize: (s) => ({ messages: s.messages, open: s.open }) },
  ),
)
