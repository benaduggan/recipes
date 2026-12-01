export const AUTH_EXPIRED_EVENT = 'recipes:auth-expired'
export const AUTH_RESTORED_EVENT = 'recipes:auth-restored'

const AUTH_RELOAD_STORAGE_KEY = 'recipes:auth-reload-at'
const AUTH_RELOAD_COOLDOWN_MS = 15_000
const VISIBILITY_RECHECK_AFTER_MS = 60_000
const NAVIGATION_PENDING_FALLBACK_MS = 4_000

export class AuthExpiredError extends Error {
  readonly isAuthExpired = true

  constructor(
    message = 'Your sign-in session expired. Refresh or sign in again to continue.',
  ) {
    super(message)
    this.name = 'AuthExpiredError'
  }
}

export function isAuthExpiredError(err: unknown): err is AuthExpiredError {
  return (
    err instanceof AuthExpiredError ||
    (typeof err === 'object' &&
      err !== null &&
      'isAuthExpired' in err &&
      (err as { isAuthExpired?: unknown }).isAuthExpired === true)
  )
}

export function isPublicSharePath(pathname: string): boolean {
  return pathname === '/share' || pathname.startsWith('/share/')
}

const dirtyEditSources = new Set<string>()

/**
 * Registers or clears an active unsaved-edits source (e.g. a dirty recipe editor,
 * import draft, or comment box). Auth self-healing avoids auto-reloading while
 * any source is dirty so user edits are never wiped.
 */
export function setUnsavedEditsDirty(sourceKey: string, dirty: boolean): void {
  if (dirty) {
    dirtyEditSources.add(sourceKey)
  } else {
    dirtyEditSources.delete(sourceKey)
  }
}

export function hasUnsavedEdits(): boolean {
  return dirtyEditSources.size > 0
}

export function clearUnsavedEdits(): void {
  dirtyEditSources.clear()
}

/**
 * Returns true for same-origin requests to protected app RPC/API endpoints
 * (TanStack Start server functions and private API routes).
 */
export function isProtectedAppEndpoint(rawUrl: string, origin: string): boolean {
  try {
    const parsed = new URL(rawUrl, origin)
    if (parsed.origin !== origin) return false
    const path = parsed.pathname
    if (path.startsWith('/api/share-media/')) return false
    return (
      path === '/_serverFn' ||
      path.startsWith('/_serverFn/') ||
      path.startsWith('/api/')
    )
  } catch {
    return false
  }
}

/**
 * Detects whether a response to a protected `/_serverFn/*` or `/api/*` call
 * was intercepted by an external reverse-proxy auth gateway (e.g. Caddy
 * `caddy-security`, `forward_auth`, Authelia, Authentik, OAuth2 Proxy).
 */
export function isAuthExpiredResponse(
  requestUrl: string,
  response: Pick<Response, 'status' | 'type' | 'redirected' | 'url' | 'headers'>,
  origin: string,
): boolean {
  if (!isProtectedAppEndpoint(requestUrl, origin)) return false

  if (response.type === 'opaqueredirect') return true
  if (response.status === 401 || response.status === 403) return true

  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('text/html')) return true

  if (response.redirected) {
    if (!response.url) return true
    try {
      const finalUrl = new URL(response.url, origin)
      if (finalUrl.origin !== origin) return true
      if (!isProtectedAppEndpoint(finalUrl.href, origin)) return true
    } catch {
      return true
    }
  }

  return false
}

export function isLikelyNetworkFetchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  if ('name' in err && (err as { name?: string }).name === 'AbortError') {
    return false
  }
  return err instanceof TypeError
}

/**
 * Heuristic used by the router error fallback to recognize errors that are
 * commonly caused by an expired reverse-proxy auth session.
 */
export function isLikelyAuthFailureError(err: unknown): boolean {
  if (isAuthExpiredError(err)) return true
  if (!err || typeof err !== 'object') return false
  const msg = 'message' in err && typeof err.message === 'string' ? err.message : ''
  if (!msg) return false
  return (
    /failed to fetch/i.test(msg) ||
    /load failed/i.test(msg) ||
    /networkerror/i.test(msg) ||
    /unexpected token ['"]?</i.test(msg) ||
    /is not valid json/i.test(msg)
  )
}

export function canAutoReloadAuth(
  now = Date.now(),
  storage: Pick<Storage, 'getItem'> | null =
    typeof window !== 'undefined' ? window.sessionStorage : null,
): boolean {
  if (!storage) return false
  try {
    const raw = storage.getItem(AUTH_RELOAD_STORAGE_KEY)
    if (!raw) return true
    const lastAttempt = Number(raw)
    if (!Number.isFinite(lastAttempt)) return true
    return now - lastAttempt >= AUTH_RELOAD_COOLDOWN_MS
  } catch {
    return true
  }
}

export function markAuthReloadAttempt(
  now = Date.now(),
  storage: Pick<Storage, 'setItem'> | null =
    typeof window !== 'undefined' ? window.sessionStorage : null,
): void {
  if (!storage) return
  try {
    storage.setItem(AUTH_RELOAD_STORAGE_KEY, String(now))
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function clearAuthReloadGuard(
  storage: Pick<Storage, 'removeItem'> | null =
    typeof window !== 'undefined' ? window.sessionStorage : null,
): void {
  if (!storage) return
  try {
    storage.removeItem(AUTH_RELOAD_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export type AuthProbeResult = 'ok' | 'expired' | 'offline'

let installed = false
let rawFetchRef: typeof window.fetch | null = null
let inflightProbe: Promise<AuthProbeResult> | null = null
let pendingNavigationHref: string | null = null
let authBannerActive = false
let reloadingNow = false

export function setPendingNavigationHref(href: string | null): void {
  pendingNavigationHref = href
}

export function setAuthBannerActive(active: boolean): void {
  authBannerActive = active
}

function resolveSameOriginTarget(preferredHref?: string | null): string {
  const fallback = window.location.href
  if (!preferredHref) return fallback
  try {
    const resolved = new URL(preferredHref, window.location.origin)
    if (resolved.origin !== window.location.origin) return fallback
    return resolved.href
  } catch {
    return fallback
  }
}

/**
 * Probes `/` with `redirect: 'manual'` so cross-origin Caddy redirects resolve
 * cleanly as `type: 'opaqueredirect'` instead of throwing a CORS TypeError.
 */
export async function probeAuthSession(
  fetchImpl?: typeof fetch,
): Promise<AuthProbeResult> {
  const fetcher =
    fetchImpl ?? rawFetchRef ?? (typeof window !== 'undefined' ? window.fetch.bind(window) : null)
  if (!fetcher) return 'ok'
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline'
  }

  if (inflightProbe) return inflightProbe

  inflightProbe = (async () => {
    try {
      const res = await fetcher('/', {
        method: 'GET',
        redirect: 'manual',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'text/html',
        },
      })

      if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) {
        return 'expired'
      }

      void res.body?.cancel?.().catch(() => {})
      return 'ok'
    } catch {
      return 'offline'
    } finally {
      inflightProbe = null
    }
  })()

  return inflightProbe
}

/**
 * Triggers automatic top-level reload to let Caddy re-authenticate seamlessly,
 * or emits the non-destructive expired-session banner when unsaved edits should
 * be preserved (or when inside the anti-loop reload cooldown).
 */
export function triggerAuthSelfHeal(options?: {
  targetHref?: string | null
  preserveCurrentPage?: boolean
}): boolean {
  if (typeof window === 'undefined') return false
  if (isPublicSharePath(window.location.pathname)) return false

  const preserve = options?.preserveCurrentPage || hasUnsavedEdits()

  if (preserve || !canAutoReloadAuth()) {
    authBannerActive = true
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
    return false
  }

  if (reloadingNow) return true
  reloadingNow = true
  markAuthReloadAttempt()

  const destination = resolveSameOriginTarget(options?.targetHref ?? pendingNavigationHref)
  window.location.assign(destination)
  return true
}

function getRequestUrlAndMethod(
  input: RequestInfo | URL,
  init?: RequestInit,
): { url: string; method: string } {
  if (typeof input === 'string') {
    return { url: input, method: (init?.method || 'GET').toUpperCase() }
  }
  if (input instanceof URL) {
    return { url: input.href, method: (init?.method || 'GET').toUpperCase() }
  }
  return {
    url: input.url,
    method: (init?.method || input.method || 'GET').toUpperCase(),
  }
}

function waitForNavigationOrThrow(): Promise<Response> {
  return new Promise<Response>((_, reject) => {
    window.setTimeout(() => {
      reloadingNow = false
      authBannerActive = true
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
      reject(new AuthExpiredError())
    }, NAVIGATION_PENDING_FALLBACK_MS)
  })
}

/**
 * Installs client-side Caddy auth-expiry detection on `window.fetch` and tab
 * visibility changes. Safe to call multiple times (idempotent).
 */
export function installAuthRecovery(): void {
  if (typeof window === 'undefined' || installed) return
  if (isPublicSharePath(window.location.pathname)) return
  installed = true

  const nativeFetch = window.fetch.bind(window)
  rawFetchRef = nativeFetch

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const { url, method } = getRequestUrlAndMethod(input, init)
    const origin = window.location.origin
    const isProtected =
      !isPublicSharePath(window.location.pathname) && isProtectedAppEndpoint(url, origin)

    if (!isProtected) {
      return nativeFetch(input, init)
    }

    const isMutating = method !== 'GET' && method !== 'HEAD'

    try {
      const response = await nativeFetch(input, init)

      if (isAuthExpiredResponse(url, response, origin)) {
        const reloading = triggerAuthSelfHeal({ preserveCurrentPage: isMutating })
        if (reloading) {
          return waitForNavigationOrThrow()
        }
        throw new AuthExpiredError()
      }

      if (response.ok && authBannerActive) {
        authBannerActive = false
        clearAuthReloadGuard()
        window.dispatchEvent(new CustomEvent(AUTH_RESTORED_EVENT))
      }

      return response
    } catch (err) {
      if (isAuthExpiredError(err)) throw err

      if (isLikelyNetworkFetchError(err)) {
        // Cross-origin redirects from Caddy auth portals (e.g. auth.domain.com or Google OAuth)
        // cause fetch() to reject with a CORS TypeError. Probe `/` with `redirect: 'manual'`
        // to distinguish expired auth from genuine offline/server-down errors.
        const probe = await probeAuthSession(nativeFetch)
        if (probe === 'expired') {
          const reloading = triggerAuthSelfHeal({ preserveCurrentPage: isMutating })
          if (reloading) {
            return waitForNavigationOrThrow()
          }
          throw new AuthExpiredError()
        }
      }

      throw err
    }
  }

  // Silently check auth when returning to a long-backgrounded tab/PWA (or after signing in via new tab)
  let hiddenAt: number | null = null

  const runReturnCheck = async () => {
    if (isPublicSharePath(window.location.pathname)) return
    const probe = await probeAuthSession(nativeFetch)
    if (probe === 'expired') {
      triggerAuthSelfHeal({ preserveCurrentPage: hasUnsavedEdits() })
    } else if (probe === 'ok' && authBannerActive) {
      authBannerActive = false
      clearAuthReloadGuard()
      window.dispatchEvent(new CustomEvent(AUTH_RESTORED_EVENT))
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const elapsed = hiddenAt !== null ? Date.now() - hiddenAt : 0
    hiddenAt = null
    if (authBannerActive || elapsed >= VISIBILITY_RECHECK_AFTER_MS) {
      void runReturnCheck()
    }
  })

  window.addEventListener('focus', () => {
    if (authBannerActive) {
      void runReturnCheck()
    }
  })
}
