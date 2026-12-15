import { normalizeAllergens, type AllergenKey } from './allergens'

const STORAGE_KEY = 'recipes:authorName'
const DIETARY_PROFILE_KEY = 'recipes:dietaryProfile'

export interface SavedDietaryProfile {
  avoidAllergens: AllergenKey[]
  dietaryNotes: string | null
}

export function getSavedAuthorName(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(STORAGE_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function setSavedAuthorName(name: string): void {
  if (typeof window === 'undefined') return
  const clean = name.trim()
  try {
    if (clean) {
      window.localStorage.setItem(STORAGE_KEY, clean)
    } else {
      window.localStorage.removeItem(STORAGE_KEY)
    }
    window.dispatchEvent(new CustomEvent('recipes:author-changed', { detail: clean }))
  } catch {
    // ignore storage errors in private browsing
  }
}

export function getSavedDietaryProfile(): SavedDietaryProfile {
  if (typeof window === 'undefined') {
    return { avoidAllergens: [], dietaryNotes: null }
  }
  try {
    const raw = window.localStorage.getItem(DIETARY_PROFILE_KEY)
    if (!raw) return { avoidAllergens: [], dietaryNotes: null }
    const parsed = JSON.parse(raw) as {
      avoidAllergens?: unknown
      dietaryNotes?: unknown
    }
    const notes =
      typeof parsed.dietaryNotes === 'string' && parsed.dietaryNotes.trim()
        ? parsed.dietaryNotes.trim().slice(0, 500)
        : null
    return {
      avoidAllergens: normalizeAllergens(parsed.avoidAllergens),
      dietaryNotes: notes,
    }
  } catch {
    return { avoidAllergens: [], dietaryNotes: null }
  }
}

export function setSavedDietaryProfile(profile: SavedDietaryProfile): void {
  if (typeof window === 'undefined') return
  try {
    const clean: SavedDietaryProfile = {
      avoidAllergens: normalizeAllergens(profile.avoidAllergens),
      dietaryNotes: profile.dietaryNotes?.trim().slice(0, 500) || null,
    }
    window.localStorage.setItem(DIETARY_PROFILE_KEY, JSON.stringify(clean))
  } catch {
    // ignore storage errors in private browsing
  }
}
