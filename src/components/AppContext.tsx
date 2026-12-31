import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  getSavedAuthorName,
  getSavedDietaryProfile,
  setSavedAuthorName,
  setSavedDietaryProfile,
} from '@/lib/identity'
import type { AllergenKey, LivePageContext, UserProfile } from '@/lib/types'
import { getHeaderIdentityFn, getUserProfileFn, setRecipeFavoriteFn, updateUserProfileFn } from '@/server/fns'

interface AuthorPromptState {
  open: boolean
  reason: string
  suggestedName: string
  resolve: ((name: string | null) => void) | null
}

interface AppContextValue {
  authorName: string
  /** True when name is injected authoritatively by Caddy auth (non-editable). */
  authManaged: boolean
  setAuthorName: (name: string) => void
  /**
   * Returns Caddy auth name immediately when behind Caddy; otherwise falls back to
   * saved localStorage name or prompts once for local dev.
   */
  ensureAuthorName: (reason?: string) => Promise<string | null>
  openAuthorPrompt: (reason?: string) => Promise<string | null>
  livePageContext: LivePageContext | null
  setLivePageContext: (ctx: LivePageContext | null) => void
  aiConfigured: boolean
  setAiConfigured: (configured: boolean) => void
  chatOpen: boolean
  setChatOpen: (open: boolean) => void
  converterOpen: boolean
  setConverterOpen: (open: boolean) => void
  userProfile: UserProfile
  favoritesReady: boolean
  favoritePending: boolean
  setFavorite: (recipeId: string, favorite: boolean) => Promise<void>
  updateUserProfile: (input: {
    avoidAllergens: AllergenKey[]
    dietaryNotes: string | null
  }) => Promise<UserProfile>
  pendingSuePrompt: string | null
  openSueWithPrompt: (prompt: string) => void
  consumePendingSuePrompt: () => string | null
  authorPrompt: AuthorPromptState
  submitAuthorPrompt: (name: string) => void
  cancelAuthorPrompt: () => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppContextProvider({ children }: { children: React.ReactNode }) {
  const [authorName, setAuthorNameState] = useState('')
  const [authManaged, setAuthManaged] = useState(false)
  const [livePageContext, setLivePageContext] = useState<LivePageContext | null>(null)
  const [aiConfigured, setAiConfigured] = useState(true)
  const [chatOpen, setChatOpenState] = useState(false)
  const [converterOpen, setConverterOpenState] = useState(false)
  const [userProfile, setUserProfile] = useState<UserProfile>({
    userKey: '',
    favoriteRecipeIds: [],
    displayName: null,
    avoidAllergens: [],
    dietaryNotes: null,
    updatedAt: null,
  })
  const [profileAuthor, setProfileAuthor] = useState<string | null>(null)
  const [favoritePending, setFavoritePending] = useState(false)
  const favoritePendingRef = useRef(false)
  const profileReadVersion = useRef(0)
  const currentAuthorRef = useRef(authorName)
  currentAuthorRef.current = authorName
  const [pendingSuePrompt, setPendingSuePrompt] = useState<string | null>(null)
  const pendingSuePromptRef = useRef<string | null>(null)
  const [identityResolved, setIdentityResolved] = useState(false)

  const setChatOpen = useCallback((open: boolean) => {
    setChatOpenState(open)
    if (open) setConverterOpenState(false)
  }, [])

  const setConverterOpen = useCallback((open: boolean) => {
    setConverterOpenState(open)
    if (open) setChatOpenState(false)
  }, [])

  const openSueWithPrompt = useCallback(
    (prompt: string) => {
      const clean = prompt.trim()
      if (!clean) return
      pendingSuePromptRef.current = clean
      setPendingSuePrompt(clean)
      setChatOpen(true)
    },
    [setChatOpen],
  )

  const consumePendingSuePrompt = useCallback(() => {
    const current = pendingSuePromptRef.current
    pendingSuePromptRef.current = null
    setPendingSuePrompt(null)
    return current
  }, [])

  const [authorPrompt, setAuthorPrompt] = useState<AuthorPromptState>({
    open: false,
    reason: '',
    suggestedName: '',
    resolve: null,
  })

  const promptResolveRef = useRef<((name: string | null) => void) | null>(null)
  const authManagedRef = useRef(false)
  const authNameRef = useRef('')

  useEffect(() => {
    const saved = getSavedAuthorName()
    if (saved) setAuthorNameState(saved)
    const cachedProfile = getSavedDietaryProfile()
    if (cachedProfile.avoidAllergens.length > 0 || cachedProfile.dietaryNotes) {
      setUserProfile((prev) => ({
        ...prev,
        displayName: saved || prev.displayName,
        avoidAllergens: cachedProfile.avoidAllergens,
        dietaryNotes: cachedProfile.dietaryNotes,
      }))
    }

    // Pull authoritative identity from Caddy auth headers (X-Token-User-Name / Email)
    getHeaderIdentityFn()
      .then((res) => {
        if (res.isAuthManaged && res.name) {
          authManagedRef.current = true
          authNameRef.current = res.name
          setAuthManaged(true)
          setAuthorNameState(res.name)
        }
      })
      .catch(() => {})
      .finally(() => {
        setIdentityResolved(true)
      })

    const onChanged = (e: Event) => {
      if (authManagedRef.current) return
      const detail = (e as CustomEvent<string>).detail
      setAuthorNameState(detail || '')
    }
    window.addEventListener('recipes:author-changed', onChanged)
    return () => window.removeEventListener('recipes:author-changed', onChanged)
  }, [])

  useEffect(() => {
    if (!identityResolved) return
    let active = true
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const readVersion = profileReadVersion.current

    const loadProfile = (attempt: number) => {
      getUserProfileFn({
        data: {
          fallbackName: !authManagedRef.current ? authorName || undefined : undefined,
        },
      })
        .then((profile) => {
          if (!active || readVersion !== profileReadVersion.current) return
          setProfileAuthor(authorName)
          if (profile.updatedAt !== null) {
            setUserProfile(profile)
            setSavedDietaryProfile({
              avoidAllergens: profile.avoidAllergens,
              dietaryNotes: profile.dietaryNotes,
            })
          } else {
            setUserProfile((prev) => ({
              ...prev,
              userKey: profile.userKey,
              favoriteRecipeIds: profile.favoriteRecipeIds,
              displayName: profile.displayName ?? prev.displayName,
            }))
          }
        })
        .catch(() => {
          if (active && readVersion === profileReadVersion.current && attempt < 2) {
            retryTimer = setTimeout(() => loadProfile(attempt + 1), 1500)
          }
        })
    }

    loadProfile(0)
    return () => {
      active = false
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [identityResolved, authorName])

  const updateUserProfile = useCallback(
    async (input: { avoidAllergens: AllergenKey[]; dietaryNotes: string | null }) => {
      const saved = await updateUserProfileFn({
        data: {
          avoidAllergens: input.avoidAllergens,
          dietaryNotes: input.dietaryNotes,
          fallbackName: !authManagedRef.current ? authorName || undefined : undefined,
        },
      })
      setUserProfile(saved)
      setSavedDietaryProfile({
        avoidAllergens: saved.avoidAllergens,
        dietaryNotes: saved.dietaryNotes,
      })
      return saved
    },
    [authorName],
  )

  const setAuthorName = useCallback((name: string) => {
    if (authManagedRef.current) return
    const clean = name.trim()
    setSavedAuthorName(clean)
    setAuthorNameState(clean)
  }, [])

  const openAuthorPrompt = useCallback(
    (reason = 'Sign your name so friends & family know who made this update'): Promise<string | null> => {
      if (authManagedRef.current && authNameRef.current) {
        return Promise.resolve(authNameRef.current)
      }
      return new Promise((resolve) => {
        promptResolveRef.current = resolve
        setAuthorPrompt({
          open: true,
          reason,
          suggestedName: authorName,
          resolve,
        })
      })
    },
    [authorName],
  )

  const ensureAuthorName = useCallback(
    async (reason?: string): Promise<string | null> => {
      if (authManagedRef.current && authNameRef.current) {
        return authNameRef.current
      }
      const current = getSavedAuthorName() || authorName
      if (current.trim()) return current.trim()
      return openAuthorPrompt(reason)
    },
    [authorName, openAuthorPrompt],
  )

  const setFavorite = useCallback(async (recipeId: string, favorite: boolean) => {
    if (favoritePendingRef.current || profileAuthor !== authorName) return
    favoritePendingRef.current = true
    setFavoritePending(true)
    try {
      const name = await ensureAuthorName('Choose your name to save favorites to your profile')
      if (!name) return
      const saved = await setRecipeFavoriteFn({
        data: {
          recipeId,
          favorite,
          fallbackName: !authManagedRef.current ? name : undefined,
        },
      })
      if (currentAuthorRef.current === name) {
        profileReadVersion.current++
        setProfileAuthor(name)
        setUserProfile((prev) => prev.userKey === saved.userKey ? {
          ...prev,
          favoriteRecipeIds: saved.favoriteRecipeIds,
        } : saved)
      }
    } finally {
      favoritePendingRef.current = false
      setFavoritePending(false)
    }
  }, [authorName, ensureAuthorName, profileAuthor])

  const submitAuthorPrompt = useCallback(
    (name: string) => {
      const clean = name.trim()
      if (!clean) return
      setAuthorName(clean)
      const resolver = promptResolveRef.current
      promptResolveRef.current = null
      setAuthorPrompt({ open: false, reason: '', suggestedName: '', resolve: null })
      resolver?.(clean)
    },
    [setAuthorName],
  )

  const cancelAuthorPrompt = useCallback(() => {
    const resolver = promptResolveRef.current
    promptResolveRef.current = null
    setAuthorPrompt({ open: false, reason: '', suggestedName: '', resolve: null })
    resolver?.(null)
  }, [])

  return (
    <AppContext.Provider
      value={{
        authorName,
        authManaged,
        setAuthorName,
        ensureAuthorName,
        openAuthorPrompt,
        livePageContext,
        setLivePageContext,
        aiConfigured,
        setAiConfigured,
        chatOpen,
        setChatOpen,
        converterOpen,
        setConverterOpen,
        userProfile,
        favoritesReady: identityResolved && profileAuthor === authorName,
        favoritePending,
        setFavorite,
        updateUserProfile,
        pendingSuePrompt,
        openSueWithPrompt,
        consumePendingSuePrompt,
        authorPrompt,
        submitAuthorPrompt,
        cancelAuthorPrompt,
      }}
    >
      {children}
    </AppContext.Provider>
  )
}

export function useAppContext() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useAppContext must be used inside AppContextProvider')
  return ctx
}
