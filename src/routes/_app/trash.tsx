import React, { useEffect, useState } from 'react'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { ArrowLeft, GitFork, RotateCcw, Trash2 } from 'lucide-react'
import {
  listDeletedRecipesFn,
  permanentlyDeleteRecipeFn,
  restoreDeletedRecipeFn,
} from '@/server/fns'
import { formatShortDate } from '@/lib/utils'

export const Route = createFileRoute('/_app/trash')({
  staleTime: 0,
  gcTime: 0,
  loader: async () => listDeletedRecipesFn(),
  component: TrashPage,
})

function TrashPage() {
  const initialDeleted = Route.useLoaderData()
  const router = useRouter()
  const [items, setItems] = useState(initialDeleted)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    setItems(initialDeleted)
  }, [initialDeleted])

  const handleRestore = async (id: string) => {
    setBusyId(id)
    try {
      await restoreDeletedRecipeFn({ data: { id } })
      setItems((prev) => prev.filter((r) => r.id !== id))
      router.clearCache()
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  const handlePermanentDelete = async (id: string, title: string) => {
    if (
      !window.confirm(
        `Permanently delete "${title}" and all its photos and revision history? This cannot be undone.`,
      )
    ) {
      return
    }
    setBusyId(id)
    try {
      await permanentlyDeleteRecipeFn({ data: { id } })
      setItems((prev) => prev.filter((r) => r.id !== id))
      router.clearCache()
      await router.invalidate()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Settings
        </Link>
        <div className="mt-1 flex items-center gap-2.5">
          <Trash2 className="h-6 w-6 text-rust" />
          <h1 className="font-display text-3xl font-semibold text-espresso">
            Recently Deleted
          </h1>
        </div>
        <p className="mt-1 text-sm text-espresso-soft">
          Deleted recipes stay safely here until someone restores or permanently removes them.
        </p>
      </div>

      {items.length === 0 ? (
        <div className="recipe-paper rounded-3xl p-10 text-center text-sm text-espresso-muted">
          Trash is empty.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((recipe) => (
            <div
              key={recipe.id}
              className="recipe-paper flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="break-words font-display text-xl font-semibold text-espresso">
                    {recipe.title}
                  </h2>
                  {recipe.parentRecipeId && (
                    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-plum-soft px-2.5 py-0.5 text-[11px] font-semibold text-plum">
                      <GitFork className="h-3 w-3 shrink-0" />
                      <span className="truncate">{recipe.remixLabel || 'Remix'}</span>
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-espresso-muted">
                  Deleted {recipe.deletedAt ? formatShortDate(recipe.deletedAt) : ''} · Last edited
                  by {recipe.updatedBy}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === recipe.id}
                  onClick={() => handleRestore(recipe.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sage px-3.5 py-2 text-xs font-semibold text-paper hover:bg-sage/90 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </button>
                <button
                  type="button"
                  disabled={busyId === recipe.id}
                  onClick={() => handlePermanentDelete(recipe.id, recipe.title)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rust/30 bg-rust-soft/60 px-3.5 py-2 text-xs font-semibold text-rust hover:bg-rust-soft disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Forever
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
