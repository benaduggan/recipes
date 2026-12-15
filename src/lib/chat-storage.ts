import { isTextUIPart, type UIMessage } from 'ai'
import { formatIngredientForDisplay } from './density'
import type {
  Comment,
  LiveRecipeContext,
  MeasureMode,
  Recipe,
  RemixTabSummary,
} from './types'

export interface SavedRemixActionState {
  status: 'saved' | 'dismissed'
  savedRemixId?: string
}

export interface SavedEditActionState {
  status: 'applied' | 'dismissed'
}

export interface SueChatThread {
  id: string
  title: string
  titleSource: 'fallback' | 'ai'
  /** Number of user messages when the AI title was last generated. */
  titledAtUserCount?: number
  scopeKey: string
  scopeLabel: string
  createdAt: string
  updatedAt: string
  messages: UIMessage[]
  remixStates: Record<string, SavedRemixActionState>
  editStates?: Record<string, SavedEditActionState>
}

const MAX_MESSAGES = 40
const MAX_THREADS = 30
const LEGACY_V2_PREFIX = 'sue:v2:'
const HISTORY_STORAGE_KEY = 'sue:v3:history'

export function getChefRemixDraftKey(rootRecipeId: string): string {
  return `chef:remix-draft:${rootRecipeId}`
}

export function getChefEditDraftKey(recipeId: string): string {
  return `chef:edit-draft:${recipeId}`
}

export function buildLiveRecipeContext(input: {
  rootRecipe: Recipe
  activeRecipe: Recipe
  remixes: RemixTabSummary[]
  sharedComments: Comment[]
  multiplier: number
  measureMode: MeasureMode
  highAltitude: boolean
  altitudeFt: number
}): LiveRecipeContext {
  const {
    rootRecipe,
    activeRecipe,
    remixes,
    sharedComments,
    multiplier,
    measureMode,
    highAltitude,
    altitudeFt,
  } = input
  const activeIsRemix = activeRecipe.id !== rootRecipe.id

  return {
    kind: 'recipe',
    recipeId: activeRecipe.id,
    rootRecipeId: rootRecipe.id,
    remixLabel: activeIsRemix
      ? activeRecipe.remixLabel || `${activeRecipe.createdBy}'s Remix`
      : null,
    remixNote: activeIsRemix ? activeRecipe.remixNote : null,
    recipeType: activeRecipe.recipeType,
    title: activeRecipe.title,
    description: activeRecipe.description,
    notes: activeRecipe.notes,
    tags: activeRecipe.tags.map((t) => t.name),
    remixes: remixes.map((r) => ({
      id: r.id,
      remixLabel: r.remixLabel,
      remixNote: r.remixNote,
    })),
    baseServings: activeRecipe.servings,
    servingsUnit: activeRecipe.servingsUnit,
    multiplier,
    measureMode,
    highAltitude: activeRecipe.recipeType === 'drink' ? false : highAltitude,
    altitudeEnabled: activeRecipe.altitudeEnabled,
    altitudeFt,
    ovenTempF: activeRecipe.ovenTempF,
    altitudeTempF: activeRecipe.altitudeTempF,
    prepTimeMin: activeRecipe.prepTimeMin,
    cookTimeMin: activeRecipe.cookTimeMin,
    panSize: activeRecipe.panSize,
    scalingNotes: activeRecipe.scalingNotes,
    altitudeCookTimeNote: activeRecipe.altitudeCookTimeNote,
    altitudeNotes: activeRecipe.altitudeNotes,
    sourceUrl: activeRecipe.sourceUrl,
    allergens: activeRecipe.allergens,
    allergensReviewed: activeRecipe.allergensReviewed,
    ingredients: activeRecipe.ingredients.map((ing) => {
      const fmt = formatIngredientForDisplay(ing, multiplier, measureMode, {
        recipeType: activeRecipe.recipeType,
      })
      return {
        display: [fmt.amountText, fmt.nameText].filter(Boolean).join(' '),
        name: ing.name,
        note: ing.note,
        altitudeNote: ing.altitudeNote,
        sectionHeader: ing.sectionHeader,
      }
    }),
    steps: activeRecipe.steps.map((s, idx) => ({
      number: idx + 1,
      sectionHeader: s.sectionHeader,
      body: s.body,
    })),
    recentComments: sharedComments.slice(-8).map((c) => ({
      authorName: c.authorName,
      body: c.recipeLabel ? `[${c.recipeLabel}] ${c.body}` : c.body,
      createdAt: c.createdAt,
    })),
  }
}

export function getChatScopeKey(
  scope: { kind: 'home' } | { kind: 'recipe'; recipeId: string },
): string {
  return scope.kind === 'home' ? 'home' : `recipe:${scope.recipeId}`
}

export function createChatThreadId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage
    }
  } catch {
    // ignore private browsing / unavailable storage
  }
  return null
}

function sanitizeMessages(raw: unknown): UIMessage[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (m): m is UIMessage =>
        m !== null &&
        typeof m === 'object' &&
        typeof (m as UIMessage).id === 'string' &&
        Array.isArray((m as UIMessage).parts),
    )
    .slice(-MAX_MESSAGES)
}

function hasConversationContent(messages: UIMessage[]): boolean {
  return messages.some((m) => m.role === 'user' || m.role === 'assistant')
}

export function extractMessagePlainText(msg: UIMessage): string {
  return msg.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join('')
}

/**
 * Derives an immediate, readable fallback title from the first user prompt
 * before (or if) an AI-generated title arrives.
 */
export function deriveFallbackChatTitle(messages: UIMessage[], scopeLabel?: string): string {
  const firstUser = messages.find((m) => m.role === 'user')
  if (firstUser) {
    const clean = extractMessagePlainText(firstUser)
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.!?]+$/, '')
    if (clean) {
      if (clean.length <= 52) return clean
      const cut = clean.slice(0, 51)
      const lastSpace = cut.lastIndexOf(' ')
      return `${(lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trim()}…`
    }
  }
  return scopeLabel?.trim() || 'New chat'
}

function sortThreadsDesc(threads: SueChatThread[]): SueChatThread[] {
  return [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

function writeThreadsToStorage(storage: Storage, threads: SueChatThread[]): SueChatThread[] {
  const sorted = sortThreadsDesc(threads).slice(0, MAX_THREADS)
  let candidate = sorted
  while (candidate.length > 0) {
    try {
      storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(candidate))
      return candidate
    } catch {
      // Quota exceeded: drop oldest thread and retry
      candidate = candidate.slice(0, -1)
    }
  }
  try {
    storage.setItem(HISTORY_STORAGE_KEY, '[]')
  } catch {
    // ignore
  }
  return []
}

function migrateLegacyV2Threads(storage: Storage): SueChatThread[] {
  const migrated: SueChatThread[] = []
  const legacyKeys: string[] = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && key.startsWith(LEGACY_V2_PREFIX)) {
        legacyKeys.push(key)
      }
    }
  } catch {
    return []
  }

  const now = new Date().toISOString()
  for (const key of legacyKeys) {
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as {
        messages?: unknown
        remixStates?: Record<string, SavedRemixActionState>
      }
      const messages = sanitizeMessages(parsed.messages)
      if (!hasConversationContent(messages)) continue
      const scopeKey = key.slice(LEGACY_V2_PREFIX.length) || 'home'
      const scopeLabel = scopeKey === 'home' ? 'Recipe Book' : 'Recipe'
      migrated.push({
        id: createChatThreadId(),
        title: deriveFallbackChatTitle(messages, scopeLabel),
        titleSource: 'fallback',
        scopeKey,
        scopeLabel,
        createdAt: now,
        updatedAt: now,
        messages,
        remixStates:
          parsed.remixStates && typeof parsed.remixStates === 'object' ? parsed.remixStates : {},
      })
    } catch {
      // skip corrupt legacy entries
    }
  }

  const saved = writeThreadsToStorage(storage, migrated)
  for (const key of legacyKeys) {
    try {
      storage.removeItem(key)
    } catch {
      // ignore
    }
  }
  return saved
}

export function loadAllChatThreads(): SueChatThread[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY)
    if (raw === null) {
      return migrateLegacyV2Threads(storage)
    }
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    const valid: SueChatThread[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Partial<SueChatThread>
      if (typeof rec.id !== 'string' || !rec.id) continue
      const messages = sanitizeMessages(rec.messages)
      if (!hasConversationContent(messages)) continue
      const scopeKey = typeof rec.scopeKey === 'string' && rec.scopeKey ? rec.scopeKey : 'home'
      const scopeLabel =
        typeof rec.scopeLabel === 'string' && rec.scopeLabel
          ? rec.scopeLabel
          : scopeKey === 'home'
            ? 'Recipe Book'
            : 'Recipe'
      const now = new Date().toISOString()
      valid.push({
        id: rec.id,
        title:
          typeof rec.title === 'string' && rec.title.trim()
            ? rec.title.trim()
            : deriveFallbackChatTitle(messages, scopeLabel),
        titleSource: rec.titleSource === 'ai' ? 'ai' : 'fallback',
        titledAtUserCount:
          typeof rec.titledAtUserCount === 'number' ? rec.titledAtUserCount : undefined,
        scopeKey,
        scopeLabel,
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : now,
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
        messages,
        remixStates:
          rec.remixStates && typeof rec.remixStates === 'object' ? rec.remixStates : {},
        editStates:
          rec.editStates && typeof rec.editStates === 'object' ? rec.editStates : {},
      })
    }
    return sortThreadsDesc(valid)
  } catch {
    return []
  }
}

export function getLatestThreadForScope(
  scopeKey: string,
  threads = loadAllChatThreads(),
): SueChatThread | null {
  return threads.find((t) => t.scopeKey === scopeKey) ?? null
}

export function upsertChatThread(input: {
  id: string
  scopeKey: string
  scopeLabel: string
  messages: UIMessage[]
  remixStates: Record<string, SavedRemixActionState>
  editStates?: Record<string, SavedEditActionState>
}): SueChatThread[] {
  const storage = getStorage()
  const current = loadAllChatThreads()
  const cleanMessages = sanitizeMessages(input.messages)

  if (!hasConversationContent(cleanMessages)) {
    return current
  }

  const now = new Date().toISOString()
  const existingIdx = current.findIndex((t) => t.id === input.id)
  const existing = existingIdx >= 0 ? current[existingIdx] : null
  const nextEditStates = input.editStates ?? existing?.editStates ?? {}

  const changed =
    !existing ||
    JSON.stringify(existing.messages) !== JSON.stringify(cleanMessages) ||
    JSON.stringify(existing.remixStates) !== JSON.stringify(input.remixStates) ||
    JSON.stringify(existing.editStates ?? {}) !== JSON.stringify(nextEditStates)

  const nextThread: SueChatThread = {
    id: input.id,
    title:
      existing?.titleSource === 'ai'
        ? existing.title
        : deriveFallbackChatTitle(cleanMessages, input.scopeLabel),
    titleSource: existing?.titleSource ?? 'fallback',
    titledAtUserCount: existing?.titledAtUserCount,
    scopeKey: existing?.scopeKey ?? input.scopeKey,
    scopeLabel: existing?.scopeLabel && existing.scopeLabel !== 'Recipe'
      ? existing.scopeLabel
      : input.scopeLabel,
    createdAt: existing?.createdAt ?? now,
    updatedAt: changed ? now : existing.updatedAt,
    messages: cleanMessages,
    remixStates: input.remixStates,
    editStates: nextEditStates,
  }

  if (existing && !changed && existing.scopeLabel === nextThread.scopeLabel && existing.title === nextThread.title) {
    return current
  }

  const nextList =
    existingIdx >= 0
      ? current.map((t, i) => (i === existingIdx ? nextThread : t))
      : [nextThread, ...current]

  return storage ? writeThreadsToStorage(storage, nextList) : sortThreadsDesc(nextList)
}

export function updateChatThreadTitle(
  threadId: string,
  title: string,
  opts?: { titleSource?: 'fallback' | 'ai'; titledAtUserCount?: number },
): SueChatThread[] {
  const storage = getStorage()
  const cleanTitle = title.trim().slice(0, 64)
  const current = loadAllChatThreads()
  if (!cleanTitle) return current

  const idx = current.findIndex((t) => t.id === threadId)
  if (idx < 0) return current

  const target = current[idx]
  const nextList = current.map((t, i) =>
    i === idx
      ? {
          ...target,
          title: cleanTitle,
          titleSource: opts?.titleSource ?? 'ai',
          titledAtUserCount: opts?.titledAtUserCount ?? target.titledAtUserCount,
        }
      : t,
  )

  return storage ? writeThreadsToStorage(storage, nextList) : nextList
}

export function deleteChatThread(threadId: string): SueChatThread[] {
  const storage = getStorage()
  const nextList = loadAllChatThreads().filter((t) => t.id !== threadId)
  return storage ? writeThreadsToStorage(storage, nextList) : nextList
}

export function clearAllChatThreads(): SueChatThread[] {
  const storage = getStorage()
  if (storage) {
    try {
      storage.setItem(HISTORY_STORAGE_KEY, '[]')
    } catch {
      // ignore
    }
  }
  return []
}
