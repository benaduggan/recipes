import type { UIMessage } from 'ai'

export interface SavedRemixActionState {
  status: 'saved' | 'dismissed'
  savedRemixId?: string
}

export interface StoredChatThread {
  messages: UIMessage[]
  remixStates: Record<string, SavedRemixActionState>
}

const MAX_MESSAGES = 40
const STORAGE_PREFIX = 'sue:v2'

export function getChatScopeKey(
  scope: { kind: 'home' } | { kind: 'recipe'; recipeId: string },
): string {
  return scope.kind === 'home'
    ? `${STORAGE_PREFIX}:home`
    : `${STORAGE_PREFIX}:recipe:${scope.recipeId}`
}

export function loadChatThread(scopeKey: string): StoredChatThread {
  if (typeof window === 'undefined') return { messages: [], remixStates: {} }
  try {
    const raw = window.localStorage.getItem(scopeKey)
    if (!raw) return { messages: [], remixStates: {} }
    const parsed = JSON.parse(raw) as Partial<StoredChatThread>
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages
          .filter(
            (m): m is UIMessage =>
              m !== null &&
              typeof m === 'object' &&
              typeof (m as UIMessage).id === 'string' &&
              Array.isArray((m as UIMessage).parts),
          )
          .slice(-MAX_MESSAGES)
      : []
    const remixStates =
      parsed.remixStates && typeof parsed.remixStates === 'object' ? parsed.remixStates : {}
    return { messages, remixStates }
  } catch {
    return { messages: [], remixStates: {} }
  }
}

export function saveChatThread(scopeKey: string, thread: StoredChatThread): void {
  if (typeof window === 'undefined') return
  try {
    const trimmed: StoredChatThread = {
      messages: thread.messages.slice(-MAX_MESSAGES),
      remixStates: thread.remixStates,
    }
    window.localStorage.setItem(scopeKey, JSON.stringify(trimmed))
  } catch {
    // ignore storage quota errors
  }
}

export function clearChatThread(scopeKey: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(scopeKey)
  } catch {
    // ignore
  }
}
