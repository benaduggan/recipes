import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { getSavedAuthorName, setSavedAuthorName } from '@/lib/identity'
import type { LivePageContext } from '@/lib/types'
import { getHeaderIdentityFn } from '@/server/fns'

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

  const setChatOpen = useCallback((open: boolean) => {
    setChatOpenState(open)
    if (open) setConverterOpenState(false)
  }, [])

  const setConverterOpen = useCallback((open: boolean) => {
    setConverterOpenState(open)
    if (open) setChatOpenState(false)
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

    const onChanged = (e: Event) => {
      if (authManagedRef.current) return
      const detail = (e as CustomEvent<string>).detail
      setAuthorNameState(detail || '')
    }
    window.addEventListener('recipes:author-changed', onChanged)
    return () => window.removeEventListener('recipes:author-changed', onChanged)
  }, [])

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
