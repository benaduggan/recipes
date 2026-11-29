import type { UIMessage } from 'ai'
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

export interface StoredChatThread {
  messages: UIMessage[]
  remixStates: Record<string, SavedRemixActionState>
}

const MAX_MESSAGES = 40
const STORAGE_PREFIX = 'sue:v2'

export function getChefRemixDraftKey(rootRecipeId: string): string {
  return `chef:remix-draft:${rootRecipeId}`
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
