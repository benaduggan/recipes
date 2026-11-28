export interface StoredChatMessage {
  id: string
  role: 'user' | 'assistant' | 'context-marker'
  content: string
  createdAt: string
}

const MAX_MESSAGES = 40

export function getChatScopeKey(scope: { kind: 'home' } | { kind: 'recipe'; recipeId: string }): string {
  return scope.kind === 'home' ? 'chat:home' : `chat:recipe:${scope.recipeId}`
}

export function loadChatHistory(scopeKey: string): StoredChatMessage[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(scopeKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.slice(-MAX_MESSAGES)
  } catch {
    return []
  }
}

export function saveChatHistory(scopeKey: string, messages: StoredChatMessage[]): void {
  if (typeof window === 'undefined') return
  try {
    const trimmed = messages.slice(-MAX_MESSAGES)
    window.localStorage.setItem(scopeKey, JSON.stringify(trimmed))
  } catch {
    // ignore storage quota errors
  }
}

export function clearChatHistory(scopeKey: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(scopeKey)
  } catch {
    // ignore
  }
}
