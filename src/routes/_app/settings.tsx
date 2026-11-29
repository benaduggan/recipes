import React, { useState } from 'react'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  DatabaseBackup,
  Loader2,
  Mountain,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import {
  getSettingsPageDataFn,
  triggerBackupFn,
  updateSettingsFn,
} from '@/server/fns'
import { useAppContext } from '@/components/AppContext'
import { formatBytes, formatShortDate } from '@/lib/utils'

export const Route = createFileRoute('/_app/settings')({
  loader: async () => getSettingsPageDataFn(),
  component: SettingsPage,
})

function SettingsPage() {
  const initial = Route.useLoaderData()
  const router = useRouter()
  const { authorName, authManaged, setAuthorName } = useAppContext()

  const [altitudeFt, setAltitudeFt] = useState(String(initial.settings.defaultAltitudeFt))
  const [altitudeDefaultOn, setAltitudeDefaultOn] = useState(
    initial.settings.altitudeDefaultOn,
  )
  const [nameInput, setNameInput] = useState(authorName)
  const [backups, setBackups] = useState(initial.backups)
  const [savingAlt, setSavingAlt] = useState(false)
  const [savedAlt, setSavedAlt] = useState(false)
  const [savedName, setSavedName] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [backupMessage, setBackupMessage] = useState<string | null>(null)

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
            <form onSubmit={handleSaveName} className="flex gap-2">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Alex"
                maxLength={80}
                className="flex-1 rounded-xl border border-border-warm bg-cream/50 px-3.5 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-paper hover:bg-rust"
              >
                {savedName && <Check className="h-3.5 w-3.5" />}
                {savedName ? 'Saved' : 'Save Name'}
              </button>
            </form>
          </>
        )}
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
            AI Sous-Chef &amp; Ingestion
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
          <span className="font-mono text-xs text-espresso-muted">
            Model: {initial.settings.aiModel}
          </span>
        </div>
      </section>

      {/* Recently Deleted Recipes */}
      <section className="recipe-paper rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trash2 className="h-5 w-5 text-rust" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-semibold text-espresso">
                  Recently Deleted
                </h2>
                {initial.deletedCount > 0 && (
                  <span className="rounded-full bg-rust-soft px-2.5 py-0.5 text-xs font-semibold text-rust">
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-cream px-4 py-2 text-xs font-semibold text-espresso transition hover:border-rust/40 hover:bg-cream-deep"
          >
            View Deleted Recipes
            <ArrowRight className="h-3.5 w-3.5 text-rust" />
          </Link>
        </div>
      </section>

      {/* Automated SQLite Backups */}
      <section className="recipe-paper rounded-3xl p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="h-5 w-5 text-sage" />
            <div>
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-sage px-4 py-2 text-xs font-semibold text-paper transition hover:bg-sage/90 disabled:opacity-50"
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
          <div className="mb-3 rounded-xl bg-sage-soft px-3.5 py-2 text-xs font-medium text-sage">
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
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <span className="font-mono font-medium text-espresso">{b.filename}</span>
                <span className="text-espresso-muted">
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
