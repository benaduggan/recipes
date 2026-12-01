import React, { useEffect, useState } from 'react'
import { UserRound, X } from 'lucide-react'
import { useAppContext } from './AppContext'

export function AuthorNameModal() {
  const { authorPrompt, submitAuthorPrompt, cancelAuthorPrompt } = useAppContext()
  const [value, setValue] = useState('')

  useEffect(() => {
    if (authorPrompt.open) {
      setValue(authorPrompt.suggestedName || '')
    }
  }, [authorPrompt.open, authorPrompt.suggestedName])

  if (!authorPrompt.open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!value.trim()) return
    submitAuthorPrompt(value.trim())
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="author-modal-title"
    >
      <div className="recipe-paper relative w-full max-w-md rounded-2xl p-6">
        <button
          type="button"
          onClick={cancelAuthorPrompt}
          className="absolute right-4 top-4 rounded-full p-1.5 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3 pr-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-butter-soft text-rust">
            <UserRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 id="author-modal-title" className="font-display text-xl font-semibold text-espresso">
              What should we call you?
            </h2>
            <p className="text-xs text-espresso-muted">
              Saved on this device — change anytime
            </p>
          </div>
        </div>

        <p className="mb-4 text-sm text-espresso-soft">{authorPrompt.reason}</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. Alex, Mom, Ben..."
            maxLength={80}
            className="w-full rounded-xl border border-border-warm bg-cream/60 px-4 py-3 text-base text-espresso placeholder:text-espresso-muted/70 focus:border-rust focus:bg-paper focus:outline-none"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelAuthorPrompt}
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-espresso-soft hover:bg-cream-deep"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!value.trim()}
              className="rounded-xl bg-rust px-5 py-2.5 text-sm font-semibold text-paper transition hover:bg-rust-dark disabled:opacity-40"
            >
              Save Name &amp; Continue
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
