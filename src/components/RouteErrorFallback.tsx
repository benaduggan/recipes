import React, { useEffect, useState } from 'react'
import { type ErrorComponentProps } from '@tanstack/react-router'
import { AlertTriangle, ChevronDown, ChevronUp, Home, Loader2, RefreshCw } from 'lucide-react'
import {
  clearAuthReloadGuard,
  isAuthExpiredError,
  isLikelyAuthFailureError,
  probeAuthSession,
  triggerAuthSelfHeal,
} from '@/lib/auth-recovery'

export function RouteErrorFallback({ error, reset }: ErrorComponentProps) {
  const [autoRecovering, setAutoRecovering] = useState(false)
  const [confirmedAuthExpired, setConfirmedAuthExpired] = useState(() =>
    isAuthExpiredError(error),
  )
  const [showDetails, setShowDetails] = useState(false)

  useEffect(() => {
    let active = true

    const attemptSelfHeal = async () => {
      if (isAuthExpiredError(error)) {
        const reloading = triggerAuthSelfHeal()
        if (active && reloading) setAutoRecovering(true)
        return
      }

      if (isLikelyAuthFailureError(error)) {
        const probe = await probeAuthSession()
        if (!active) return
        if (probe === 'expired') {
          setConfirmedAuthExpired(true)
          const reloading = triggerAuthSelfHeal()
          if (reloading) setAutoRecovering(true)
        }
      }
    }

    void attemptSelfHeal()
    return () => {
      active = false
    }
  }, [error])

  const handleReload = () => {
    clearAuthReloadGuard()
    window.location.reload()
  }

  const errorMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'An unexpected error occurred while loading this page.'

  if (autoRecovering) {
    return (
      <div className="mx-auto my-12 max-w-md px-4">
        <div className="recipe-paper rounded-3xl p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-butter-soft text-rust">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-espresso">
            Refreshing your session…
          </h1>
          <p className="mt-2 text-sm text-espresso-soft">
            Your sign-in token expired. Redirecting to sign you back in automatically.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto my-10 max-w-lg px-4">
      <div className="recipe-paper rounded-3xl p-6 text-center sm:p-8">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rust-soft text-rust">
          <AlertTriangle className="h-6 w-6" />
        </div>

        <h1 className="font-display text-2xl font-semibold text-espresso">
          {confirmedAuthExpired ? 'Your session expired' : 'Couldn’t load this page'}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-espresso-soft">
          {confirmedAuthExpired
            ? 'Your sign-in session timed out in the background. Reload to sign right back in and pick up where you left off.'
            : 'Something interrupted this request—often a timed-out sign-in session or a brief connection hiccup. Reloading usually fixes it right away.'}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handleReload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rust px-5 py-2.5 text-sm font-semibold text-paper shadow-xs transition hover:bg-rust-dark"
          >
            <RefreshCw className="h-4 w-4" />
            {confirmedAuthExpired ? 'Sign In & Reload' : 'Reload Page'}
          </button>

          {!confirmedAuthExpired && (
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-4 py-2.5 text-sm font-semibold text-espresso transition hover:bg-cream-deep"
            >
              Try Again
            </button>
          )}

          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-cream/70 px-4 py-2.5 text-sm font-semibold text-espresso-soft transition hover:bg-cream-deep hover:text-espresso"
          >
            <Home className="h-4 w-4" />
            Home
          </a>
        </div>

        <div className="mt-5 border-t border-border-warm/80 pt-3">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-espresso-muted hover:text-espresso"
          >
            {showDetails ? 'Hide' : 'Show'} technical details
            {showDetails ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          {showDetails && (
            <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-cream/70 p-3 text-left font-mono text-[11px] break-all whitespace-pre-wrap text-rust">
              {errorMessage}
            </pre>
          )}
        </div>
      </div>
    </div>
  )
}
