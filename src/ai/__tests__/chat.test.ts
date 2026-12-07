import { describe, expect, it } from 'vitest'
import { migrateChat, upsertChat, type ChatMessage } from '../chat'

const msg = (id: string, role: ChatMessage['role'], text: string, at: number): ChatMessage => ({ id, role, text, at })

describe('chat history', () => {
  it('moves the old single conversation into the first chat without losing anything', () => {
    const messages = [msg('a', 'user', 'What do I need to send today to balance everything?', 1), msg('b', 'assistant', 'Send $640 from Everyday', 2)]
    const out = migrateChat({ messages, open: false }, 0) as { chats: { id: string; title: string; messages: ChatMessage[] }[]; currentId: string; messages: ChatMessage[]; open: boolean }
    expect(out.open).toBe(false)
    expect(out.messages).toEqual(messages)
    expect(out.chats).toHaveLength(1)
    expect(out.chats[0].id).toBe(out.currentId)
    expect(out.chats[0].messages).toEqual(messages)
    expect(out.chats[0].title).toBe('What do I need to send today to balance everyth…')
  })

  it('starts empty when there was no old conversation', () => {
    const out = migrateChat(undefined, 0) as { chats: unknown[]; messages: unknown[] }
    expect(out.chats).toEqual([])
    expect(out.messages).toEqual([])
  })

  it('leaves current data alone', () => {
    const state = { chats: [], currentId: 'c1', messages: [], open: true }
    expect(migrateChat(state, 2)).toBe(state)
  })

  it('keeps chats newest first and never stores empty ones', () => {
    let chats = upsertChat([], 'c1', [msg('a', 'user', 'first', 1)])
    chats = upsertChat(chats, 'c2', [msg('b', 'user', 'second', 5)])
    expect(chats.map((c) => c.id)).toEqual(['c2', 'c1'])
    chats = upsertChat(chats, 'c1', [msg('a', 'user', 'first', 1), msg('c', 'assistant', 'reply', 9)])
    expect(chats.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(upsertChat(chats, 'c3', [])).toHaveLength(2)
  })
})
