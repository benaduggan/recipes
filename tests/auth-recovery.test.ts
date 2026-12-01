import { describe, expect, it, vi } from 'vitest'
import {
  AuthExpiredError,
  canAutoReloadAuth,
  clearAuthReloadGuard,
  clearUnsavedEdits,
  hasUnsavedEdits,
  isAuthExpiredError,
  isAuthExpiredResponse,
  isLikelyAuthFailureError,
  isLikelyNetworkFetchError,
  isProtectedAppEndpoint,
  isPublicSharePath,
  markAuthReloadAttempt,
  probeAuthSession,
  setUnsavedEditsDirty,
} from '@/lib/auth-recovery'

const ORIGIN = 'https://recipes.example.com'

function makeResponseLike(overrides: {
  status?: number
  type?: ResponseType
  redirected?: boolean
  url?: string
  contentType?: string
}): Pick<Response, 'status' | 'type' | 'redirected' | 'url' | 'headers'> {
  const headers = new Headers()
  if (overrides.contentType) {
    headers.set('content-type', overrides.contentType)
  }
  return {
    status: overrides.status ?? 200,
    type: overrides.type ?? 'basic',
    redirected: overrides.redirected ?? false,
    url: overrides.url ?? `${ORIGIN}/_serverFn/test`,
    headers,
  }
}

describe('Caddy auth expiry detection & recovery helpers', () => {
  it('identifies protected app endpoints while excluding public share media and external URLs', () => {
    expect(isProtectedAppEndpoint('/_serverFn/listRecipes', ORIGIN)).toBe(true)
    expect(isProtectedAppEndpoint(`${ORIGIN}/_serverFn/getRecipe?payload=1`, ORIGIN)).toBe(true)
    expect(isProtectedAppEndpoint('/api/ai/chat', ORIGIN)).toBe(true)
    expect(isProtectedAppEndpoint('/api/uploads', ORIGIN)).toBe(true)
    expect(isProtectedAppEndpoint('/api/share-media/abc/123', ORIGIN)).toBe(false)
    expect(isProtectedAppEndpoint('/share/token123', ORIGIN)).toBe(false)
    expect(isProtectedAppEndpoint('https://other.example.com/_serverFn/foo', ORIGIN)).toBe(false)
  })

  it('classifies public share paths and tracks unsaved-edits dirty state independently per source', () => {
    expect(isPublicSharePath('/share/abc123')).toBe(true)
    expect(isPublicSharePath('/share')).toBe(true)
    expect(isPublicSharePath('/recipes/corn-casserole')).toBe(false)

    clearUnsavedEdits()
    expect(hasUnsavedEdits()).toBe(false)

    setUnsavedEditsDirty('recipe-editor', true)
    expect(hasUnsavedEdits()).toBe(true)

    setUnsavedEditsDirty('comments-form', true)
    setUnsavedEditsDirty('recipe-editor', false)
    // Still dirty because comments-form still has unsaved input
    expect(hasUnsavedEdits()).toBe(true)

    setUnsavedEditsDirty('comments-form', false)
    expect(hasUnsavedEdits()).toBe(false)
  })

  it('detects all Caddy auth expiry response patterns on protected endpoints', () => {
    // Normal JSON/framed responses are NOT expired
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({ status: 200, contentType: 'application/json' }),
        ORIGIN,
      ),
    ).toBe(false)
    expect(
      isAuthExpiredResponse(
        '/api/ai/chat',
        makeResponseLike({ status: 200, contentType: 'text/event-stream' }),
        ORIGIN,
      ),
    ).toBe(false)
    expect(
      isAuthExpiredResponse(
        '/api/uploads',
        makeResponseLike({ status: 400, contentType: 'application/json' }),
        ORIGIN,
      ),
    ).toBe(false)

    // 401 / 403 from Caddy auth
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({ status: 401, contentType: 'application/json' }),
        ORIGIN,
      ),
    ).toBe(true)
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({ status: 403, contentType: 'text/plain' }),
        ORIGIN,
      ),
    ).toBe(true)

    // Opaque redirect from manual-redirect fetch
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({ status: 0, type: 'opaqueredirect' }),
        ORIGIN,
      ),
    ).toBe(true)

    // Same-origin redirect to Caddy login portal returning 200 HTML
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({
          status: 200,
          redirected: true,
          url: `${ORIGIN}/auth/login`,
          contentType: 'text/html; charset=utf-8',
        }),
        ORIGIN,
      ),
    ).toBe(true)

    // Inline HTML login page returned without redirect
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({
          status: 200,
          redirected: false,
          contentType: 'text/html',
        }),
        ORIGIN,
      ),
    ).toBe(true)

    // Cross-origin redirect to external auth portal
    expect(
      isAuthExpiredResponse(
        '/_serverFn/listRecipes',
        makeResponseLike({
          status: 200,
          redirected: true,
          url: 'https://auth.example.com/oauth2/google',
          contentType: 'text/plain',
        }),
        ORIGIN,
      ),
    ).toBe(true)
  })

  it('distinguishes network TypeError from AbortError and identifies auth errors', () => {
    expect(isLikelyNetworkFetchError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isLikelyNetworkFetchError(new TypeError('Load failed'))).toBe(true)
    const abortErr = new DOMException('Aborted', 'AbortError')
    expect(isLikelyNetworkFetchError(abortErr)).toBe(false)
    expect(isLikelyNetworkFetchError(new Error('Validation failed'))).toBe(false)

    const authErr = new AuthExpiredError()
    expect(isAuthExpiredError(authErr)).toBe(true)
    expect(isLikelyAuthFailureError(authErr)).toBe(true)
    expect(isLikelyAuthFailureError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isLikelyAuthFailureError(new SyntaxError("Unexpected token '<', \"<!doctype\""))).toBe(true)
    expect(isLikelyAuthFailureError(new Error('Recipe not found'))).toBe(false)
  })

  it('enforces reload cooldown to prevent infinite reload loops', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
    }

    expect(canAutoReloadAuth(100_000, mockStorage)).toBe(true)
    markAuthReloadAttempt(100_000, mockStorage)
    // Inside 15s cooldown -> blocked
    expect(canAutoReloadAuth(105_000, mockStorage)).toBe(false)
    expect(canAutoReloadAuth(114_999, mockStorage)).toBe(false)
    // Past 15s cooldown -> allowed again
    expect(canAutoReloadAuth(115_000, mockStorage)).toBe(true)
    // Clearing resets guard immediately
    markAuthReloadAttempt(200_000, mockStorage)
    expect(canAutoReloadAuth(201_000, mockStorage)).toBe(false)
    clearAuthReloadGuard(mockStorage)
    expect(canAutoReloadAuth(201_000, mockStorage)).toBe(true)
  })

  it('probes `/` with redirect: manual to distinguish expired Caddy auth from offline', async () => {
    const expiredFetch = vi.fn(async () => ({
      type: 'opaqueredirect' as ResponseType,
      status: 0,
      body: null,
    })) as unknown as typeof fetch
    expect(await probeAuthSession(expiredFetch)).toBe('expired')
    expect(expiredFetch).toHaveBeenCalledWith(
      '/',
      expect.objectContaining({ redirect: 'manual', cache: 'no-store' }),
    )

    const unauthorizedFetch = vi.fn(async () => ({
      type: 'basic' as ResponseType,
      status: 401,
      body: null,
    })) as unknown as typeof fetch
    expect(await probeAuthSession(unauthorizedFetch)).toBe('expired')

    const cancel = vi.fn(async () => {})
    const okFetch = vi.fn(async () => ({
      type: 'basic' as ResponseType,
      status: 200,
      body: { cancel },
    })) as unknown as typeof fetch
    expect(await probeAuthSession(okFetch)).toBe('ok')
    expect(cancel).toHaveBeenCalled()

    const offlineFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    expect(await probeAuthSession(offlineFetch)).toBe('offline')
  })
})
