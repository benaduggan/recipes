import React, { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ChefHat,
  ChevronDown,
  ExternalLink,
  PenLine,
  Plus,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { useAppContext } from './AppContext'
import { AuthorNameModal } from './AuthorNameModal'
import { BrandIcon } from './BrandIcon'
import { MeasurementConverter } from './MeasurementConverter'
import { SueDrawer } from './SueDrawer'
import {
  AUTH_EXPIRED_EVENT,
  AUTH_RESTORED_EVENT,
  clearAuthReloadGuard,
  setAuthBannerActive,
} from '@/lib/auth-recovery'
import { cn } from '@/lib/utils'

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    authorName,
    authManaged,
    openAuthorPrompt,
    chatOpen,
    setChatOpen,
    converterOpen,
    setConverterOpen,
  } = useAppContext()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  useEffect(() => {
    const onExpired = () => {
      setSessionExpired(true)
      setAuthBannerActive(true)
    }
    const onRestored = () => {
      setSessionExpired(false)
      setAuthBannerActive(false)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    window.addEventListener(AUTH_RESTORED_EVENT, onRestored)
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
      window.removeEventListener(AUTH_RESTORED_EVENT, onRestored)
    }
  }, [])

  return (
    <div className="min-h-dvh pb-10 md:pb-24">
      <header className="sticky top-0 z-30 border-b border-border-warm bg-cream/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
          <Link
            to="/"
            className="group flex min-w-0 items-center gap-2 text-espresso transition hover:text-rust sm:gap-2.5"
          >
            <BrandIcon className="h-9 w-9 shrink-0 drop-shadow-xs transition-transform duration-150 group-hover:scale-[1.04] sm:h-11 sm:w-11" />
            <span className="truncate font-display text-lg font-semibold tracking-tight sm:text-xl">
              Recipes
            </span>
          </Link>

          <nav className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Mobile-only header triggers for Quick Converter & Ask Sue (replaces floating dock on mobile) */}
            <button
              type="button"
              onClick={() => setConverterOpen(!converterOpen)}
              title="Quick Measurement Converter"
              aria-label="Open Quick Measurement Converter"
              aria-pressed={converterOpen}
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition md:hidden',
                converterOpen
                  ? 'border-rust bg-butter-soft text-rust'
                  : 'border-border-warm bg-paper text-espresso-soft hover:border-rust/50 hover:text-espresso',
              )}
            >
              <Scale className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setChatOpen(!chatOpen)}
              title="Ask Sue (AI Sous-Chef)"
              aria-label="Open Sue AI sous-chef"
              aria-pressed={chatOpen}
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition md:hidden',
                chatOpen
                  ? 'bg-rust text-cream ring-2 ring-butter/60'
                  : 'bg-espresso text-butter hover:bg-rust',
              )}
            >
              <ChefHat className="h-4 w-4" />
            </button>

            {/* + New Recipe Dropdown */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-rust px-2.5 py-2 text-xs font-semibold text-paper shadow-xs transition hover:bg-rust-dark sm:min-h-[38px] sm:gap-1.5 sm:px-3.5 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New Recipe</span>
                <span className="sm:hidden">New</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </button>

              {menuOpen && (
                <div className="recipe-paper absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl p-1.5">
                  <Link
                    to="/recipes/import"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition hover:bg-butter-soft/70"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-rust" />
                    <div>
                      <div className="text-sm font-semibold text-espresso">Import with AI</div>
                      <div className="text-[11px] text-espresso-muted">
                        Paste text or cookbook photo
                      </div>
                    </div>
                  </Link>
                  <Link
                    to="/recipes/new"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition hover:bg-cream"
                  >
                    <PenLine className="mt-0.5 h-4 w-4 shrink-0 text-espresso-soft" />
                    <div>
                      <div className="text-sm font-semibold text-espresso">Write Manually</div>
                      <div className="text-[11px] text-espresso-muted">
                        Blank recipe card editor
                      </div>
                    </div>
                  </Link>
                </div>
              )}
            </div>

            <Link
              to="/settings"
              title="Settings, Trash & Backups"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-espresso-soft transition hover:bg-cream-deep hover:text-espresso"
              aria-label="Settings"
            >
              <Settings className="h-4 w-4" />
            </Link>

            {authorName &&
              (authManaged ? (
                <span
                  className="hidden max-w-[140px] items-center gap-1.5 rounded-full border border-border-warm bg-paper px-3 py-1.5 text-xs font-medium text-espresso-soft sm:inline-flex md:max-w-[200px]"
                  title={`Signed in via Google Auth as ${authorName}`}
                >
                  <UserRound className="h-3.5 w-3.5 shrink-0 text-rust" />
                  <span className="truncate">{authorName}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthorPrompt('Change your saved display name')}
                  className="hidden max-w-[140px] items-center gap-1.5 rounded-full border border-border-warm bg-paper px-3 py-1.5 text-xs font-medium text-espresso-soft transition hover:border-rust/40 hover:text-espresso sm:inline-flex md:max-w-[200px]"
                  title="Change display name"
                >
                  <UserRound className="h-3.5 w-3.5 shrink-0 text-rust" />
                  <span className="truncate">{authorName}</span>
                </button>
              ))}
          </nav>
        </div>
      </header>

      {sessionExpired && (
        <div
          role="alert"
          className="border-b border-butter bg-butter-soft/95 text-espresso"
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 sm:px-6">
            <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rust" />
              <span className="leading-snug">
                <strong className="font-semibold">Your sign-in session expired.</strong> Re-sign in
                in a new tab to keep any unsaved edits, or reload this page.
              </span>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-rust px-3 py-1.5 text-xs font-semibold text-paper transition hover:bg-rust-dark"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Sign in (new tab)
              </a>
              <button
                type="button"
                onClick={() => {
                  clearAuthReloadGuard()
                  window.location.reload()
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso transition hover:bg-cream-deep"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload
              </button>
              <button
                type="button"
                onClick={() => {
                  setSessionExpired(false)
                  setAuthBannerActive(false)
                }}
                aria-label="Dismiss session notice"
                className="rounded-lg p-1 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-3.5 py-5 sm:px-6 sm:py-8">{children}</main>

      {/* Desktop-only floating kitchen tools dock (moved into header on mobile) */}
      {!chatOpen && !converterOpen && (
        <div className="fixed bottom-5 right-5 z-40 hidden flex-col items-stretch gap-2.5 md:flex">
          <button
            type="button"
            onClick={() => setConverterOpen(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-border-warm bg-paper px-4 py-3 text-sm font-semibold text-espresso shadow-lg ring-1 ring-espresso/5 transition hover:-translate-y-0.5 hover:border-rust/50 hover:bg-butter-soft active:translate-y-0"
            aria-label="Open Quick Measurement Converter"
          >
            <Scale className="h-4 w-4 text-rust" />
            <span>Convert</span>
          </button>

          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-espresso px-4 py-3 text-sm font-semibold text-cream shadow-lg ring-2 ring-butter/60 transition hover:-translate-y-0.5 hover:bg-rust active:translate-y-0"
            aria-label="Open Sue AI sous-chef"
          >
            <ChefHat className="h-5 w-5 text-butter" />
            <span>Ask Sue</span>
          </button>
        </div>
      )}

      <AuthorNameModal />
      <MeasurementConverter />
      <SueDrawer />
    </div>
  )
}
