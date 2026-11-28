const STORAGE_KEY = 'recipes:authorName'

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
