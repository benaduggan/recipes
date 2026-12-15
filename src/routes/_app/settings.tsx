import React, { useEffect, useState } from 'react'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  DatabaseBackup,
  Loader2,
  MessageSquarePlus,
  Mountain,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import {
  deleteFeedbackFn,
  getSettingsPageDataFn,
  triggerBackupFn,
  updateFeedbackStatusFn,
  updateSettingsFn,
} from '@/server/fns'
import { ALLERGEN_DEFINITIONS } from '@/lib/allergens'
import type { AllergenKey, AppFeedback, FeedbackCategory } from '@/lib/types'
import { useAppContext } from '@/components/AppContext'
import { cn, formatBytes, formatShortDate } from '@/lib/utils'

const FEEDBACK_CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; className: string }
> = {
  'recipe-request': {
    label: 'Recipe Request',
    className: 'bg-butter-soft text-espresso',
  },
  feature: {
    label: 'Feature',
    className: 'bg-plum-soft text-plum',
  },
  bug: {
    label: 'Bug',
    className: 'bg-rust-soft text-rust',
  },
  ux: {
    label: 'UX',
    className: 'bg-alpine-soft text-alpine',
  },
  other: {
    label: 'Other',
    className: 'bg-cream-deep text-espresso-soft',
  },
}

export const Route = createFileRoute('/_app/settings')({
  staleTime: 0,
  gcTime: 0,
  loader: async () => getSettingsPageDataFn(),
  component: SettingsPage,
})

function SettingsPage() {
  const initial = Route.useLoaderData()
  const router = useRouter()
  const { authorName, authManaged, setAuthorName, userProfile, updateUserProfile } =
    useAppContext()

  const [altitudeFt, setAltitudeFt] = useState(String(initial.settings.defaultAltitudeFt))
  const [altitudeDefaultOn, setAltitudeDefaultOn] = useState(
    initial.settings.altitudeDefaultOn,
  )
  const [nameInput, setNameInput] = useState(authorName)
  const [avoidAllergens, setAvoidAllergens] = useState<AllergenKey[]>(userProfile.avoidAllergens)
  const [dietaryNotes, setDietaryNotes] = useState(userProfile.dietaryNotes ?? '')
  const [savingDietary, setSavingDietary] = useState(false)
  const [savedDietary, setSavedDietary] = useState(false)
  const [dietaryError, setDietaryError] = useState<string | null>(null)
  const [backups, setBackups] = useState(initial.backups)
  const [feedbackItems, setFeedbackItems] = useState<AppFeedback[]>(initial.feedback)
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null)
  const [savingAlt, setSavingAlt] = useState(false)
  const [savedAlt, setSavedAlt] = useState(false)
  const [savedName, setSavedName] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [backupMessage, setBackupMessage] = useState<string | null>(null)

  useEffect(() => {
    setAltitudeFt(String(initial.settings.defaultAltitudeFt))
    setAltitudeDefaultOn(initial.settings.altitudeDefaultOn)
    setBackups(initial.backups)
    setFeedbackItems(initial.feedback)
  }, [initial])

  useEffect(() => {
    setNameInput((prev) => (prev === '' ? authorName : prev))
  }, [authorName])

  useEffect(() => {
    setAvoidAllergens(userProfile.avoidAllergens)
    setDietaryNotes(userProfile.dietaryNotes ?? '')
  }, [userProfile.avoidAllergens, userProfile.dietaryNotes])

  const openFeedbackCount = feedbackItems.filter((f) => f.status === 'open').length

  const handleToggleFeedbackStatus = async (item: AppFeedback) => {
    const nextStatus = item.status === 'open' ? 'resolved' : 'open'
    setBusyFeedbackId(item.id)
    try {
      const updated = await updateFeedbackStatusFn({
        data: { id: item.id, status: nextStatus },
      })
      if (updated) {
        setFeedbackItems((prev) =>
          prev
            .map((f) => (f.id === item.id ? updated : f))
            .sort((a, b) => {
              if (a.status !== b.status) return a.status === 'open' ? -1 : 1
              return b.createdAt.localeCompare(a.createdAt)
            }),
        )
      }
    } finally {
      setBusyFeedbackId(null)
    }
  }

  const handleDeleteFeedback = async (id: string) => {
    setBusyFeedbackId(id)
    try {
      await deleteFeedbackFn({ data: { id } })
      setFeedbackItems((prev) => prev.filter((f) => f.id !== id))
    } finally {
      setBusyFeedbackId(null)
    }
  }

  const handleSaveAltitude = async (e: React.FormEvent) => {
    e.preventDefault()
    const num = Number(altitudeFt)
    if (!Number.isFinite(num) || num < 0) return
    setSavingAlt(true)
    try {
      await updateSettingsFn({
        data: {
          defaultAltitudeFt: Math.round(num),
          altitudeDefaultOn,
        },
      })
      setSavedAlt(true)
      setTimeout(() => setSavedAlt(false), 2000)
      await router.invalidate()
    } finally {
      setSavingAlt(false)
    }
  }

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault()
    setAuthorName(nameInput)
    setSavedName(true)
    setTimeout(() => setSavedName(false), 2000)
  }

  const toggleProfileAllergen = (key: AllergenKey) => {
    setAvoidAllergens((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    )
  }

  const handleSaveDietary = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingDietary(true)
    setDietaryError(null)
    try {
      await updateUserProfile({
        avoidAllergens,
        dietaryNotes: dietaryNotes.trim() || null,
      })
      setSavedDietary(true)
      setTimeout(() => setSavedDietary(false), 2000)
    } catch (err) {
      setDietaryError(err instanceof Error ? err.message : 'Failed to save dietary restrictions')
    } finally {
      setSavingDietary(false)
    }
  }

  const handleBackupNow = async () => {
    setBackingUp(true)
    setBackupMessage(null)
    try {
      const res = await triggerBackupFn()
      setBackups(res.backups)
      setBackupMessage(
        `Created snapshot ${res.created.filename} (${formatBytes(res.created.sizeBytes)}).`,
      )
    } catch (err) {
      setBackupMessage(err instanceof Error ? err.message : 'Backup failed')
    } finally {
      setBackingUp(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Recipes
        </Link>
        <h1 className="mt-1 font-display text-3xl font-semibold text-espresso">
          Kitchen Settings
        </h1>
      </div>

      {/* Identity */}
      <section className="recipe-paper rounded-3xl p-6">
        <div className="mb-3 flex items-center gap-2.5">
          <UserRound className="h-5 w-5 text-rust" />
          <h2 className="font-display text-xl font-semibold text-espresso">
            Your Identity
          </h2>
        </div>

        {authManaged ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-sage/25 bg-sage-soft/60 px-4 py-3 text-sm text-espresso">
            <ShieldCheck className="h-4 w-4 shrink-0 text-sage" />
            <span>
              Signed in via Google Auth as <strong>{authorName}</strong>. Your name is applied
              automatically to recipes, edits, and notes.
            </span>
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-espresso-muted">
              Local dev mode (no reverse-proxy auth headers detected). Stored in this browser&rsquo;s
              localStorage for recipes, edits, and cooking notes.
            </p>
            <form onSubmit={handleSaveName} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Alex"
                maxLength={80}
                className="min-w-0 flex-1 rounded-xl border border-border-warm bg-cream/50 px-3.5 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-paper hover:bg-rust"
              >
                {savedName && <Check className="h-3.5 w-3.5" />}
                {savedName ? 'Saved' : 'Save Name'}
              </button>
            </form>
          </>
        )}
      </section>

      {/* Dietary Restrictions & Allergens */}
      <section className="recipe-paper rounded-3xl p-6">
        <div className="mb-3 flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-rust" />
          <div>
            <h2 className="font-display text-xl font-semibold text-espresso">
              Dietary Restrictions &amp; Allergens
            </h2>
            <p className="text-xs text-espresso-muted">
              Used for quick search filtering, warnings on recipe cards, and tailored ingredient swaps from Sue.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveDietary} className="space-y-4">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              Allergens to avoid
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_DEFINITIONS.map((def) => {
                const checked = avoidAllergens.includes(def.key)
                return (
                  <label
                    key={def.key}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition select-none',
                      checked
                        ? 'border-rust bg-rust-soft text-rust'
                        : 'border-border-warm bg-cream/55 text-espresso-soft hover:border-rust/40 hover:text-espresso',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProfileAllergen(def.key)}
                      className="h-3.5 w-3.5 rounded accent-rust"
                    />
                    <span>{def.label}</span>
                  </label>
                )
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="dietary-notes"
              className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted"
            >
              Additional Dietary Notes (optional)
            </label>
            <textarea
              id="dietary-notes"
              rows={2}
              maxLength={500}
              value={dietaryNotes}
              onChange={(e) => setDietaryNotes(e.target.value)}
              placeholder="e.g. No cilantro, vegetarian, strict celiac cross-contamination, prefer oat milk…"
              className="w-full rounded-xl border border-border-warm bg-cream/50 px-3.5 py-2.5 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
          </div>

          {dietaryError && (
            <div className="rounded-xl border border-rust/30 bg-rust-soft px-3.5 py-2 text-xs text-rust">
              {dietaryError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={savingDietary}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rust px-4 py-2 text-xs font-semibold text-paper transition hover:bg-rust-dark disabled:opacity-50"
            >
              {savingDietary && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savedDietary && !savingDietary && <Check className="h-3.5 w-3.5" />}
              {savedDietary ? 'Saved' : 'Save Dietary Preferences'}
            </button>
            {(avoidAllergens.length > 0 || dietaryNotes.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setAvoidAllergens([])
                  setDietaryNotes('')
                }}
                className="text-xs font-medium text-espresso-muted hover:text-rust"
              >
                Clear selections
              </button>
            )}
          </div>
        </form>
      </section>

      {/* High Altitude Settings */}
      <section className="recipe-paper rounded-3xl p-6">
        <div className="mb-3 flex items-center gap-2.5">
          <Mountain className="h-5 w-5 text-alpine" />
          <h2 className="font-display text-xl font-semibold text-espresso">
            High-Altitude Settings
          </h2>
        </div>
        <p className="mb-4 text-xs text-espresso-muted">
          Configure the reference elevation (e.g. 5,300 ft for Denver / Front Range) and whether
          High-Altitude mode starts toggled on or off when opening recipe cards.
        </p>
        <form onSubmit={handleSaveAltitude} className="space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              max="20000"
              step="100"
              value={altitudeFt}
              onChange={(e) => setAltitudeFt(e.target.value)}
              className="w-36 rounded-xl border border-border-warm bg-cream/50 px-3.5 py-2 text-sm font-semibold text-espresso focus:border-alpine focus:bg-paper focus:outline-none"
            />
            <span className="text-sm text-espresso-soft">feet</span>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-espresso">
            <input
              type="checkbox"
              checked={altitudeDefaultOn}
              onChange={(e) => setAltitudeDefaultOn(e.target.checked)}
              className="h-4 w-4 rounded accent-alpine"
            />
            <span>Enable High-Altitude mode by default on recipe cards (off by default)</span>
          </label>

          <div>
            <button
              type="submit"
              disabled={savingAlt}
              className="inline-flex items-center gap-1.5 rounded-xl bg-alpine px-4 py-2 text-xs font-semibold text-paper hover:bg-alpine/90 disabled:opacity-50"
            >
              {savedAlt && <Check className="h-3.5 w-3.5" />}
              {savedAlt ? 'Saved' : 'Save Altitude Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* AI Configuration Status */}
      <section className="recipe-paper rounded-3xl p-6">
        <div className="mb-2 flex items-center gap-2.5">
          <Sparkles className="h-5 w-5 text-rust" />
          <h2 className="font-display text-xl font-semibold text-espresso">
            Sue (AI Sous-Chef) &amp; Ingestion
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              initial.settings.aiConfigured
                ? 'bg-sage-soft text-sage'
                : 'bg-butter-soft text-espresso-soft'
            }`}
          >
            {initial.settings.aiConfigured ? 'Connected via OpenRouter' : 'OPENROUTER_API_KEY not set'}
          </span>
          <span className="break-all font-mono text-xs text-espresso-muted">
            Model: {initial.settings.aiModel}
          </span>
        </div>
      </section>

      {/* Feedback & Recipe Requests (logged by Sue) */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <MessageSquarePlus className="h-5 w-5 shrink-0 text-rust" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-semibold text-espresso">
                  Feedback &amp; Recipe Requests
                </h2>
                {openFeedbackCount > 0 && (
                  <span className="shrink-0 rounded-full bg-butter-soft px-2.5 py-0.5 text-xs font-semibold text-espresso">
                    {openFeedbackCount} open
                  </span>
                )}
              </div>
              <p className="text-xs text-espresso-muted">
                App ideas, bug reports, and recipe requests logged while chatting with Sue.
              </p>
            </div>
          </div>
        </div>

        {feedbackItems.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-warm bg-cream/40 px-4 py-5 text-center text-xs text-espresso-muted">
            Nothing logged yet. Tell Sue about a recipe you want added or a feature idea and it will
            appear here.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {feedbackItems.map((item) => {
              const cat = FEEDBACK_CATEGORY_META[item.category] ?? FEEDBACK_CATEGORY_META.other
              const isResolved = item.status === 'resolved'
              const isBusy = busyFeedbackId === item.id
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border p-4 transition ${
                    isResolved
                      ? 'border-border-warm/60 bg-cream/35 opacity-70'
                      : 'border-border-warm bg-paper'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${cat.className}`}
                        >
                          {cat.label}
                        </span>
                        <span className="text-[11px] font-medium text-espresso-muted">
                          {item.submittedBy} · {formatShortDate(item.createdAt)}
                        </span>
                        {item.pageContext && (
                          <span className="max-w-full truncate text-[11px] text-espresso-muted/80">
                            · {item.pageContext}
                          </span>
                        )}
                      </div>
                      <div
                        className={`break-words text-sm font-semibold text-espresso ${
                          isResolved ? 'line-through' : ''
                        }`}
                      >
                        {item.summary}
                      </div>
                      {item.details && item.details !== item.summary && (
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-espresso-soft">
                          {item.details}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleFeedbackStatus(item)}
                        title={isResolved ? 'Reopen item' : 'Mark resolved'}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition disabled:opacity-50 ${
                          isResolved
                            ? 'bg-sage-soft text-sage hover:bg-sage-soft/80'
                            : 'border border-border-warm bg-cream text-espresso-soft hover:border-sage/40 hover:text-sage'
                        }`}
                      >
                        {isResolved ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Circle className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {isResolved ? 'Resolved' : 'Resolve'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteFeedback(item.id)}
                        title="Delete feedback item"
                        aria-label="Delete feedback item"
                        className="cursor-pointer rounded-lg p-1.5 text-espresso-muted transition hover:bg-rust-soft hover:text-rust disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Recently Deleted Recipes */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <Trash2 className="h-5 w-5 shrink-0 text-rust" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-semibold text-espresso">
                  Recently Deleted
                </h2>
                {initial.deletedCount > 0 && (
                  <span className="shrink-0 rounded-full bg-rust-soft px-2.5 py-0.5 text-xs font-semibold text-rust">
                    {initial.deletedCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-espresso-muted">
                Restore deleted recipes or permanently remove them from the book.
              </p>
            </div>
          </div>

          <Link
            to="/trash"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border-warm bg-cream px-4 py-2 text-xs font-semibold text-espresso transition hover:border-rust/40 hover:bg-cream-deep"
          >
            View Deleted Recipes
            <ArrowRight className="h-3.5 w-3.5 text-rust" />
          </Link>
        </div>
      </section>

      {/* Automated SQLite Backups */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-6">
        <div className="mb-3 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <DatabaseBackup className="h-5 w-5 shrink-0 text-sage" />
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold text-espresso">
                SQLite Backups
              </h2>
              <p className="text-xs text-espresso-muted">
                Automated weekly snapshot (Sundays at 3:00 AM) via{' '}
                <code className="font-mono">VACUUM INTO</code> (keeps last 12).
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={backingUp}
            onClick={handleBackupNow}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sage px-4 py-2 text-xs font-semibold text-paper transition hover:bg-sage/90 disabled:opacity-50"
          >
            {backingUp ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <DatabaseBackup className="h-3.5 w-3.5" />
            )}
            Backup Now
          </button>
        </div>

        {backupMessage && (
          <div className="mb-3 break-words rounded-xl bg-sage-soft px-3.5 py-2 text-xs font-medium text-sage">
            {backupMessage}
          </div>
        )}

        {backups.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border-warm bg-cream/40 px-4 py-5 text-center text-xs text-espresso-muted">
            No backups recorded yet. Click &ldquo;Backup Now&rdquo; to create an immediate snapshot.
          </p>
        ) : (
          <ul className="divide-y divide-border-warm rounded-2xl border border-border-warm bg-cream/40">
            {backups.map((b) => (
              <li
                key={b.filename}
                className="flex flex-col gap-0.5 px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <span className="min-w-0 break-all font-mono font-medium text-espresso sm:truncate">
                  {b.filename}
                </span>
                <span className="shrink-0 text-espresso-muted">
                  {formatBytes(b.sizeBytes)} · {formatShortDate(b.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
