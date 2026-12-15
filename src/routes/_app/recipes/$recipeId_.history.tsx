import React, { useState } from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import { listRevisionsFn, restoreRevisionFn } from '@/server/fns'
import { getAllergenShortLabel, normalizeAllergens } from '@/lib/allergens'
import type { Recipe, RecipeSnapshot } from '@/lib/types'
import { formatShortDate } from '@/lib/utils'
import { useAppContext } from '@/components/AppContext'

export const Route = createFileRoute('/_app/recipes/$recipeId_/history')({
  staleTime: 0,
  gcTime: 0,
  loader: async ({ params }) => {
    return listRevisionsFn({ data: { recipeId: params.recipeId } })
  },
  component: RecipeHistoryPage,
})

function summarizeDiff(current: Recipe, snapshot: RecipeSnapshot): string[] {
  const changes: string[] = []
  if ((snapshot.recipeType ?? 'food') !== current.recipeType) {
    changes.push(`Type was ${snapshot.recipeType ?? 'food'}`)
  }
  if (snapshot.title !== current.title) {
    changes.push(`Title was "${snapshot.title}"`)
  }
  if ((snapshot.notes ?? null) !== (current.notes ?? null)) {
    changes.push('Notes & variations differed')
  }
  if (snapshot.servings !== current.servings) {
    changes.push(`Yield was ${snapshot.servings} ${snapshot.servingsUnit}`)
  }
  if (snapshot.ovenTempF !== current.ovenTempF) {
    changes.push(`Oven temp was ${snapshot.ovenTempF ?? 'none'}°F`)
  }
  if (snapshot.ingredients.length !== current.ingredients.length) {
    changes.push(
      `${snapshot.ingredients.length} ingredients (current has ${current.ingredients.length})`,
    )
  } else {
    const oldNames = snapshot.ingredients.map((i) => `${i.quantity ?? ''} ${i.unit ?? ''} ${i.name}`).join('|')
    const curNames = current.ingredients.map((i) => `${i.quantity ?? ''} ${i.unit ?? ''} ${i.name}`).join('|')
    if (oldNames !== curNames) changes.push('Ingredient amounts or names differed')
  }
  if (snapshot.steps.length !== current.steps.length) {
    changes.push(`${snapshot.steps.length} steps (current has ${current.steps.length})`)
  } else {
    const oldSteps = snapshot.steps.map((s) => s.body).join('|')
    const curSteps = current.steps.map((s) => s.body).join('|')
    if (oldSteps !== curSteps) changes.push('Instruction wording differed')
  }
  const oldTags = [...snapshot.tags].sort().join(',')
  const curTags = current.tags.map((t) => t.name).sort().join(',')
  if (oldTags !== curTags) {
    changes.push(`Tags: ${snapshot.tags.join(', ') || 'none'}`)
  }
  const oldAllergens = normalizeAllergens(snapshot.allergens ?? [])
  const curAllergens = normalizeAllergens(current.allergens)
  if (oldAllergens.join(',') !== curAllergens.join(',')) {
    changes.push(
      `Allergens were ${oldAllergens.length > 0 ? oldAllergens.map(getAllergenShortLabel).join(', ') : 'none'}`,
    )
  }
  if (changes.length === 0) changes.push('Minor metadata or formatting difference')
  return changes
}

function RecipeHistoryPage() {
  const { recipe, revisions } = Route.useLoaderData()
  const { ensureAuthorName } = useAppContext()
  const router = useRouter()
  const navigate = useNavigate()

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!recipe) {
    return (
      <div className="recipe-paper rounded-3xl p-8 text-center">
        <h1 className="font-display text-2xl font-semibold text-espresso">Recipe not found</h1>
      </div>
    )
  }

  const backParams = { recipeId: recipe.parentRecipeId ?? recipe.id }
  const backSearch = recipe.parentRecipeId ? { remix: recipe.id } : {}

  const handleRestore = async (revisionId: string) => {
    const name = await ensureAuthorName('Sign your name to restore this version')
    if (!name) return

    setRestoringId(revisionId)
    setError(null)
    try {
      await restoreRevisionFn({
        data: { recipeId: recipe.id, revisionId, authorName: name },
      })
      router.clearCache()
      await navigate({ to: '/recipes/$recipeId', params: backParams, search: backSearch })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore version')
      setRestoringId(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link
          to="/recipes/$recipeId"
          params={backParams}
          search={backSearch}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {recipe.remixLabel ? `${recipe.title} (${recipe.remixLabel})` : recipe.title}
        </Link>
        <div className="mt-1 flex items-center gap-2.5">
          <History className="h-6 w-6 shrink-0 text-rust" />
          <h1 className="font-display text-3xl font-semibold text-espresso">
            Revision History
          </h1>
        </div>
        <p className="mt-1 text-sm text-espresso-soft">
          Every edit automatically saves the prior version here. Restoring an older version also
          saves the current one, so nothing is ever lost.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rust/30 bg-rust-soft px-4 py-3 text-sm text-rust">
          {error}
        </div>
      )}

      {revisions.length === 0 ? (
        <div className="recipe-paper rounded-3xl p-8 text-center text-sm text-espresso-muted">
          No previous revisions yet—this recipe is still on its original version.
        </div>
      ) : (
        <div className="space-y-3">
          {revisions.map((rev, idx) => {
            const snapshot = JSON.parse(rev.snapshotJson) as RecipeSnapshot
            const diffs = summarizeDiff(recipe, snapshot)
            const isExpanded = expandedId === rev.id

            return (
              <div key={rev.id} className="recipe-paper rounded-2xl p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="shrink-0 rounded-full bg-cream-deep px-2.5 py-0.5 text-xs font-semibold text-espresso">
                        Snapshot #{revisions.length - idx}
                      </span>
                      <span className="text-xs text-espresso-muted">
                        Saved before edit by <strong className="text-espresso">{rev.editedBy}</strong>
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-espresso-muted">
                      {formatShortDate(rev.createdAt)}
                    </div>
                    <ul className="mt-2.5 list-disc space-y-0.5 pl-4 text-xs break-words text-espresso-soft">
                      {diffs.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : rev.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-border-warm bg-cream/70 px-3 py-1.5 text-xs font-semibold text-espresso-soft hover:bg-cream-deep"
                    >
                      {isExpanded ? (
                        <>
                          Hide <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          Inspect <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={restoringId !== null}
                      onClick={() => handleRestore(rev.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rust px-3.5 py-1.5 text-xs font-semibold text-paper hover:bg-rust-dark disabled:opacity-50"
                    >
                      {restoringId === rev.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      Restore this version
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 grid gap-4 border-t border-border-warm pt-4 text-xs sm:grid-cols-2">
                    <div>
                      <h3 className="mb-1.5 font-semibold uppercase tracking-wider text-espresso-muted">
                        Ingredients ({snapshot.ingredients.length})
                      </h3>
                      <ul className="space-y-1 text-espresso-soft">
                        {snapshot.ingredients.map((ing, i) => (
                          <li key={i}>
                            {[ing.quantity, ing.unit, ing.name, ing.note ? `(${ing.note})` : '']
                              .filter((v) => v != null && v !== '')
                              .join(' ')}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="mb-1.5 font-semibold uppercase tracking-wider text-espresso-muted">
                        Instructions ({snapshot.steps.length})
                      </h3>
                      <ol className="list-decimal space-y-1 pl-4 text-espresso-soft">
                        {snapshot.steps.map((s, i) => (
                          <li key={i}>{s.body}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
