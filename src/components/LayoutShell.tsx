import React, { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  BookOpen,
  ChevronDown,
  PenLine,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useAppContext } from './AppContext'
import { AuthorNameModal } from './AuthorNameModal'
import { AskChefDrawer } from './AskChefDrawer'

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const { authorName, authManaged, openAuthorPrompt } = useAppContext()
  const [menuOpen, setMenuOpen] = useState(false)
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

  return (
    <div className="min-h-dvh pb-24">
      <header className="sticky top-0 z-30 border-b border-border-warm bg-cream/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="group flex items-center gap-2.5 text-espresso transition hover:text-rust"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-espresso text-butter shadow-xs transition group-hover:bg-rust">
              <BookOpen className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <div className="font-display text-lg font-semibold tracking-tight">
                Family Table
              </div>
              <div className="hidden text-[11px] font-medium text-espresso-muted sm:block">
                Friends &amp; Family Recipe Book
              </div>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5 sm:gap-2">
            {/* + New Recipe Dropdown */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rust px-3.5 py-2 text-xs font-semibold text-paper shadow-xs transition hover:bg-rust-dark sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>New Recipe</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </button>

              {menuOpen && (
                <div className="recipe-paper absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl p-1.5">
                  <Link
                    to="/recipes/import"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition hover:bg-butter-soft/70"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-rust" />
                    <div>
                      <div className="text-sm font-semibold text-espresso">Import with AI</div>
                      <div className="text-[11px] text-espresso-muted">
                        Paste text, URL, or cookbook photo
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
              to="/trash"
              title="Recently Deleted"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-espresso-soft transition hover:bg-cream-deep hover:text-espresso"
              aria-label="Recently deleted recipes"
            >
              <Trash2 className="h-4 w-4" />
            </Link>

            <Link
              to="/settings"
              title="Settings & Backups"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-espresso-soft transition hover:bg-cream-deep hover:text-espresso"
              aria-label="Settings"
            >
              <Settings className="h-4 w-4" />
            </Link>

            {authorName &&
              (authManaged ? (
                <span
                  className="hidden items-center gap-1.5 rounded-full border border-border-warm bg-paper px-3 py-1.5 text-xs font-medium text-espresso-soft sm:inline-flex"
                  title="Signed in via Google Auth"
                >
                  <UserRound className="h-3.5 w-3.5 text-rust" />
                  {authorName}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthorPrompt('Change your saved display name')}
                  className="hidden items-center gap-1.5 rounded-full border border-border-warm bg-paper px-3 py-1.5 text-xs font-medium text-espresso-soft transition hover:border-rust/40 hover:text-espresso sm:inline-flex"
                  title="Change display name"
                >
                  <UserRound className="h-3.5 w-3.5 text-rust" />
                  {authorName}
                </button>
              ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      <AuthorNameModal />
      <AskChefDrawer />
    </div>
  )
}
