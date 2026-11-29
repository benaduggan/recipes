import React, { useState } from 'react'
import { Check, Copy, ExternalLink, Link2, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react'
import { generateShareTokenFn, revokeShareTokenFn } from '@/server/fns'

interface ShareModalProps {
  open: boolean
  recipeId: string
  recipeTitle: string
  shareToken: string | null
  onClose: () => void
  onTokenChange: (token: string | null) => void
}

export function ShareModal({
  open,
  recipeId,
  recipeTitle,
  shareToken,
  onClose,
  onTokenChange,
}: ShareModalProps) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const shareUrl =
    shareToken && typeof window !== 'undefined'
      ? `${window.location.origin}/share/${shareToken}`
      : shareToken
        ? `/share/${shareToken}`
        : ''

  const handleGenerate = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await generateShareTokenFn({ data: { recipeId } })
      onTokenChange(res.token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate link')
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async () => {
    setBusy(true)
    setError(null)
    try {
      await revokeShareTokenFn({ data: { recipeId } })
      onTokenChange(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke link')
    } finally {
      setBusy(false)
    }
  }

  const handleCopy = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy automatically — please select and copy the link above.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/50 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div
        className="recipe-paper relative w-full max-w-lg rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sage-soft text-sage">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h2 id="share-modal-title" className="font-display text-xl font-semibold text-espresso">
              Share Public Link
            </h2>
            <p className="text-xs text-espresso-muted">{recipeTitle}</p>
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-sage/20 bg-sage-soft/60 p-3.5 text-xs leading-relaxed text-espresso-soft">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-sage">
            <ShieldCheck className="h-4 w-4" />
            Strictly read-only &amp; isolated
          </div>
          Recipients can use batch scaling, weight/volume switching, high-altitude mode, and
          checklists on this single card. They cannot browse other recipes, view family comments,
          edit anything, or chat with Sue.
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rust-soft px-3.5 py-2.5 text-sm text-rust">
            {error}
          </div>
        )}

        {shareToken ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 rounded-xl border border-border-warm bg-cream/70 px-3.5 py-2.5 font-mono text-xs text-espresso"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rust px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-rust-dark"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm pt-4">
              <a
                href={`/share/${shareToken}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-alpine hover:underline"
              >
                <ExternalLink className="h-4 w-4" />
                Open public preview
              </a>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-2 text-xs font-medium text-espresso-soft hover:bg-cream-deep disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRevoke}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rust/30 bg-rust-soft/60 px-3 py-2 text-xs font-semibold text-rust hover:bg-rust-soft disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Revoke Link
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-espresso-soft">
              This recipe is currently <strong>private</strong> to your friends &amp; family group.
              Generate a secret URL to text it to someone outside the group.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerate}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rust px-4 py-3 text-sm font-semibold text-paper transition hover:bg-rust-dark disabled:opacity-50"
            >
              <Link2 className="h-4 w-4" />
              {busy ? 'Generating…' : 'Create Public Share Link'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
