import React, { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, Link2, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { generateShareTokenFn } from '@/server/fns'
import { buildSharePath, type CookingState } from '@/lib/share-settings'
import { computeMultiplierFromServings, formatServingsCount, formatYieldUnit } from '@/lib/scaling'
import type { MeasureMode, Recipe } from '@/lib/types'

interface ShareModalProps {
  open: boolean
  cookingState: CookingState
  recipe: Recipe
  recipeId: string
  recipeTitle: string
  shareToken: string | null
  onClose: () => void
  onTokenChange: (token: string | null) => void
}

export function ShareModal({
  open,
  cookingState,
  recipe,
  recipeId,
  recipeTitle,
  shareToken,
  onClose,
  onTokenChange,
}: ShareModalProps) {
  const [defaults, setDefaults] = useState(cookingState)
  const [servingsText, setServingsText] = useState(String(Number((recipe.servings * cookingState.multiplier).toFixed(4))))
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Defensive fallback: if a recipe ever opens without a token (e.g. legacy state), provision one automatically
  useEffect(() => {
    if (!open || shareToken || busy) return
    let active = true
    setBusy(true)
    setError(null)
    generateShareTokenFn({ data: { recipeId } })
      .then((res) => {
        if (active) onTokenChange(res.token)
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to prepare share link')
        }
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [open, shareToken, recipeId])

  if (!open) return null

  const sharePath = shareToken ? buildSharePath(shareToken, defaults) : ''
  const shareUrl = sharePath && typeof window !== 'undefined'
    ? `${window.location.origin}${sharePath}`
    : sharePath
  const isDrink = recipe.recipeType === 'drink'
  const measureOptions: Array<[MeasureMode, string]> = isDrink
    ? [['volume', 'fl oz'], ['ml', 'mL'], ['spoons', 'tbsp / tsp'], ['grams', 'g']]
    : [['volume', 'Volume'], ['grams', 'Weight (g)'], ['ounces', 'Weight (oz)']]

  const handleRegenerate = async () => {
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const res = await generateShareTokenFn({ data: { recipeId } })
      onTokenChange(res.token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate link')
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
        className="recipe-paper relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3.5 top-3.5 rounded-full p-1.5 text-espresso-muted hover:bg-cream-deep hover:text-espresso sm:right-4 sm:top-4"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3 pr-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage">
            <Link2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 id="share-modal-title" className="font-display text-xl font-semibold text-espresso">
              Share Public Link
            </h2>
            <p className="truncate text-xs text-espresso-muted">{recipeTitle}</p>
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-sage/20 bg-sage-soft/60 p-3.5 text-xs leading-relaxed text-espresso-soft">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-sage">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Anyone with the link can view this recipe
          </div>
          Guests can adjust the cooking settings and use checklists in the public card.
          Signed-in family members can open the full recipe.
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rust-soft px-3.5 py-2.5 text-sm text-rust">
            {error}
          </div>
        )}

        {shareToken ? (
          <div className="space-y-4">
            <fieldset className="space-y-3 rounded-xl border border-border-warm p-3">
              <legend className="px-1 text-xs font-semibold text-espresso">Cooking defaults</legend>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-medium text-espresso-soft">
                  <span>{formatYieldUnit(recipe.servingsUnit, 2)}</span>
                  <input
                    type="number"
                    min={recipe.servings * 0.1}
                    max={recipe.servings * 50}
                    step="any"
                    value={servingsText}
                    onChange={(e) => {
                      setServingsText(e.target.value)
                      const target = Number(e.target.value)
                      if (Number.isFinite(target) && target > 0) {
                        setDefaults((prev) => ({ ...prev, multiplier: computeMultiplierFromServings(recipe.servings, target) }))
                        setCopied(false)
                      }
                    }}
                    onBlur={() => setServingsText(String(Number((recipe.servings * defaults.multiplier).toFixed(4))))}
                    className="w-full rounded-lg border border-border-warm bg-paper px-2 py-2 text-sm text-espresso"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-espresso-soft">
                  <span>Measurements</span>
                  <select
                    value={defaults.measureMode}
                    onChange={(e) => {
                      setDefaults((prev) => ({ ...prev, measureMode: e.target.value as MeasureMode }))
                      setCopied(false)
                    }}
                    className="w-full rounded-lg border border-border-warm bg-paper px-2 py-2 text-sm text-espresso"
                  >
                    {measureOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              </div>
              {!isDrink && (
                <label className="flex items-center gap-2 text-xs font-medium text-espresso-soft">
                  <input
                    type="checkbox"
                    checked={defaults.highAltitude}
                    onChange={(e) => {
                      setDefaults((prev) => ({ ...prev, highAltitude: e.target.checked }))
                      setCopied(false)
                    }}
                    className="h-4 w-4 accent-rust"
                  />
                  High altitude
                </label>
              )}
              <p className="text-xs text-espresso-muted">
                Opens with {formatServingsCount(recipe.servings, defaults.multiplier)} {formatYieldUnit(recipe.servingsUnit, recipe.servings * defaults.multiplier)}. Recipients start with a fresh checklist.
              </p>
            </fieldset>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-xl border border-border-warm bg-cream/70 px-3.5 py-2.5 font-mono text-xs text-espresso"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rust px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-rust-dark"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm pt-4">
              <a
                href={buildSharePath(shareToken, defaults, true)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-alpine hover:underline"
              >
                <ExternalLink className="h-4 w-4 shrink-0" />
                Open public preview
              </a>

              <button
                type="button"
                disabled={busy}
                onClick={handleRegenerate}
                title="Generate a new link and invalidate the old one"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-2 text-xs font-medium text-espresso-soft hover:bg-cream-deep disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                New link
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-border-warm bg-cream/50 px-4 py-6 text-sm text-espresso-muted">
            <Loader2 className="h-4 w-4 animate-spin text-rust" />
            Preparing share link…
          </div>
        )}
      </div>
    </div>
  )
}
