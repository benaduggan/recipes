import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { UIMessage } from 'ai'
import {
  clearAllChatThreads,
  createChatThreadId,
  deleteChatThread,
  deriveFallbackChatTitle,
  getChatScopeKey,
  getLatestThreadForScope,
  loadAllChatThreads,
  updateChatThreadTitle,
  upsertChatThread,
} from '@/lib/chat-storage'
import { cleanGeneratedChatTitle } from '@/server/ai'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

function makeMsg(id: string, role: 'user' | 'assistant' | 'system', text: string): UIMessage {
  return {
    id,
    role,
    parts: [{ type: 'text', text }],
  }
}

describe('Sue chat history storage & title helpers', () => {
  const originalLocalStorage = globalThis.localStorage

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    })
  })

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    })
  })

  it('derives clean fallback titles and sanitizes AI-generated titles', () => {
    expect(
      deriveFallbackChatTitle([makeMsg('1', 'user', 'What can I swap for buttermilk?')], 'Corn Casserole'),
    ).toBe('What can I swap for buttermilk')

    const longTitle = deriveFallbackChatTitle([
      makeMsg(
        '1',
        'user',
        'Can I double this recipe and bake it in a 9x13 glass pan at 5,300 feet without drying out the edges?',
      ),
    ])
    expect(longTitle.endsWith('…')).toBe(true)
    expect(longTitle.length).toBeLessThanOrEqual(52)

    expect(cleanGeneratedChatTitle('  **"Brown Butter & Altitude Swaps."**\nSecond line')).toBe(
      'Brown Butter & Altitude Swaps',
    )
    expect(cleanGeneratedChatTitle('Title: Bourbon substitute for Whiskey Sour!')).toBe(
      'Bourbon substitute for Whiskey Sour',
    )
  })

  it('persists multiple threads, updates titles without touching updatedAt, and deletes cleanly', () => {
    const t1 = createChatThreadId()
    const t2 = createChatThreadId()
    const homeScope = getChatScopeKey({ kind: 'home' })
    const recipeScope = getChatScopeKey({ kind: 'recipe', recipeId: 'corn-1' })

    // System-only or empty threads are ignored
    expect(
      upsertChatThread({
        id: 'empty-1',
        scopeKey: homeScope,
        scopeLabel: 'Recipe Book',
        messages: [makeMsg('s1', 'system', 'Context updated')],
        remixStates: {},
      }),
    ).toHaveLength(0)

    upsertChatThread({
      id: t1,
      scopeKey: recipeScope,
      scopeLabel: 'Sweet Corn Casserole',
      messages: [
        makeMsg('u1', 'user', 'Can I use greek yogurt instead of sour cream?'),
        makeMsg('a1', 'assistant', 'Yes! Use full-fat Greek yogurt 1:1.'),
      ],
      remixStates: {},
    })

    const afterT2 = upsertChatThread({
      id: t2,
      scopeKey: homeScope,
      scopeLabel: 'Recipe Book',
      messages: [makeMsg('u2', 'user', 'Convert 1.5 cups brown sugar to grams')],
      remixStates: {},
    })
    expect(afterT2).toHaveLength(2)
    expect(getLatestThreadForScope(recipeScope)?.id).toBe(t1)
    expect(getLatestThreadForScope(homeScope)?.id).toBe(t2)

    const beforeUpdatedAt = loadAllChatThreads().find((t) => t.id === t1)!.updatedAt
    const titled = updateChatThreadTitle(t1, 'Greek yogurt swap for Corn Casserole', {
      titleSource: 'ai',
      titledAtUserCount: 1,
    })
    const updatedT1 = titled.find((t) => t.id === t1)!
    expect(updatedT1.title).toBe('Greek yogurt swap for Corn Casserole')
    expect(updatedT1.titleSource).toBe('ai')
    expect(updatedT1.titledAtUserCount).toBe(1)
    expect(updatedT1.updatedAt).toBe(beforeUpdatedAt)

    // Subsequent message upserts preserve the AI title
    upsertChatThread({
      id: t1,
      scopeKey: recipeScope,
      scopeLabel: 'Sweet Corn Casserole',
      messages: [
        makeMsg('u1', 'user', 'Can I use greek yogurt instead of sour cream?'),
        makeMsg('a1', 'assistant', 'Yes! Use full-fat Greek yogurt 1:1.'),
        makeMsg('u2', 'user', 'Thanks!'),
      ],
      remixStates: {},
    })
    expect(loadAllChatThreads().find((t) => t.id === t1)?.title).toBe(
      'Greek yogurt swap for Corn Casserole',
    )

    expect(deleteChatThread(t1)).toHaveLength(1)
    expect(clearAllChatThreads()).toHaveLength(0)
  })

  it('migrates legacy sue:v2:* threads into v3 history and removes old keys', () => {
    globalThis.localStorage.setItem(
      'sue:v2:home',
      JSON.stringify({
        messages: [makeMsg('u1', 'user', 'Suggest a holiday cocktail')],
        remixStates: {},
      }),
    )
    globalThis.localStorage.setItem(
      'sue:v2:recipe:mac-123',
      JSON.stringify({
        messages: [makeMsg('u2', 'user', 'How do I keep the cheese sauce silky?')],
        remixStates: {},
      }),
    )

    const migrated = loadAllChatThreads()
    expect(migrated).toHaveLength(2)
    expect(migrated.some((t) => t.scopeKey === 'home' && t.title === 'Suggest a holiday cocktail')).toBe(
      true,
    )
    expect(
      migrated.some(
        (t) => t.scopeKey === 'recipe:mac-123' && t.title === 'How do I keep the cheese sauce silky',
      ),
    ).toBe(true)
    expect(globalThis.localStorage.getItem('sue:v2:home')).toBeNull()
    expect(globalThis.localStorage.getItem('sue:v2:recipe:mac-123')).toBeNull()
  })
})
