import React, { useEffect, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Clock,
  Loader2,
  MessageSquare,
  Mountain,
  PenLine,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { z } from 'zod'
import { getHomeAiContextFn, listRecipesFn } from '@/server/fns'
import type { RecipeSort } from '@/server/recipes'
import type { RecipeSummary, Tag } from '@/lib/types'
import { cn, formatTotalTime } from '@/lib/utils'
import { useAppContext } from '@/components/AppContext'

const MAX_VISIBLE_TAGS = 8

const HomeSearchSchema = z.object({
  q: z.string().optional(),
  tag: z.string().optional(),
  sort: z.enum(['recent', 'alpha']).optional(),
})

export const Route = createFileRoute('/_app/')({
  validateSearch: (search) => HomeSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({
    q: search.q,
    tag: search.tag,
    sort: search.sort,
  }),
  loader: async ({ deps }) => {
    return listRecipesFn({
      data: {
        q: deps.q,
        tags: deps.tag ? [deps.tag] : undefined,
        sort: deps.sort,
      },
    })
  },
  component: HomePage,
})

function HomePage() {
  const initialData = Route.useLoaderData()
  const searchParams = Route.useSearch()
  const { setLivePageContext, setAiConfigured } = useAppContext()

  const [query, setQuery] = useState(searchParams.q ?? '')
  const [selectedTags, setSelectedTags] = useState<string[]>(
    searchParams.tag ? [searchParams.tag] : [],
  )
  const [showAllTags, setShowAllTags] = useState(false)
  const [sort, setSort] = useState<RecipeSort>(searchParams.sort ?? 'recent')
  const [recipes, setRecipes] = useState<RecipeSummary[]>(initialData.recipes)
  const [allTags, setAllTags] = useState<Tag[]>(initialData.allTags)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setRecipes(initialData.recipes)
    setAllTags(initialData.allTags)
    setAiConfigured(initialData.settings.aiConfigured)
  }, [initialData, setAiConfigured])

  useEffect(() => {
    if (searchParams.tag && !selectedTags.includes(searchParams.tag)) {
      setSelectedTags([searchParams.tag])
    }
  }, [searchParams.tag])

  // Populate Ask Chef home library index
  useEffect(() => {
    let active = true
    getHomeAiContextFn()
      .then((ctx) => {
        if (active) setLivePageContext(ctx)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [setLivePageContext, recipes.length])

  // Instant FTS5 search & multi-tag filter
  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await listRecipesFn({
          data: {
            q: query.trim() || undefined,
            tags: selectedTags.length > 0 ? selectedTags : undefined,
            sort,
          },
        })
        setRecipes(res.recipes)
        setAllTags(res.allTags)
      } finally {
        setLoading(false)
      }
    }, 140)
    return () => clearTimeout(timer)
  }, [query, selectedTags, sort])

  const toggleTag = (tagName: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName],
    )
  }

  // Show top tags by usage (always keeping any selected tags visible)
  const visibleTags = showAllTags
    ? allTags
    : [
        ...allTags.filter((t) => selectedTags.includes(t.name)),
        ...allTags.filter((t) => !selectedTags.includes(t.name)),
      ].slice(0, Math.max(MAX_VISIBLE_TAGS, selectedTags.length))

  const hiddenTagCount = Math.max(0, allTags.length - visibleTags.length)
  const hasFilters = Boolean(query.trim() || selectedTags.length > 0)

  return (
    <div className="space-y-6">
      {/* Search Bar & Controls */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-espresso sm:text-3xl">
            What are we cooking up today?
          </h1>

          {/* Sort selector */}
          <div className="flex items-center gap-1.5 self-start rounded-full border border-border-warm bg-cream/70 p-1 md:self-auto">
            {(
              [
                ['recent', 'Recently Added'],
                ['alpha', 'A–Z'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSort(key)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold transition',
                  sort === key
                    ? 'bg-espresso text-paper'
                    : 'text-espresso-soft hover:text-espresso',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Instant FTS5 Search Input */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Search titles, ingredients ("jiffy", "sour cream"), tags, or notes…'
            className="w-full rounded-2xl border border-border-warm bg-cream/55 py-3.5 pl-11 pr-10 text-sm text-espresso placeholder:text-espresso-muted/75 focus:border-rust focus:bg-paper focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Multi-Tag Filter Chips (capped to keep search compact) */}
        {allTags.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {visibleTags.map((tag) => {
              const active = selectedTags.includes(tag.name)
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.name)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition',
                    active
                      ? 'border-rust bg-rust text-paper shadow-xs'
                      : 'border-border-warm bg-paper text-espresso-soft hover:border-rust/40 hover:bg-butter-soft/50',
                  )}
                >
                  #{tag.name}
                </button>
              )
            })}
            {hiddenTagCount > 0 && !showAllTags && (
              <button
                type="button"
                onClick={() => setShowAllTags(true)}
                className="rounded-full border border-dashed border-border-warm bg-cream/60 px-3 py-1 text-xs font-medium text-espresso-muted transition hover:border-espresso/40 hover:text-espresso"
              >
                +{hiddenTagCount} more
              </button>
            )}
            {showAllTags && allTags.length > MAX_VISIBLE_TAGS && (
              <button
                type="button"
                onClick={() => setShowAllTags(false)}
                className="rounded-full px-2.5 py-1 text-xs font-medium text-espresso-muted hover:text-espresso"
              >
                Show fewer
              </button>
            )}
            {selectedTags.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTags([])}
                className="ml-1 text-xs font-medium text-rust hover:underline"
              >
                Clear tags
              </button>
            )}
          </div>
        )}
      </section>

      {/* Results Header */}
      <div className="flex items-center justify-between px-1 text-xs font-medium text-espresso-muted">
        <span>
          {loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
            </span>
          ) : (
            `${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'}${hasFilters ? ' matching' : ''}`
          )}
        </span>
      </div>

      {/* Empty States */}
      {recipes.length === 0 ? (
        <section className="recipe-paper rounded-3xl px-6 py-12 text-center">
          {hasFilters ? (
            <>
              <h2 className="font-display text-2xl font-semibold text-espresso">
                No matching recipes
              </h2>
              <p className="mt-2 text-sm text-espresso-muted">
                Try a different ingredient or clear your active tag filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setSelectedTags([])
                }}
                className="mt-5 rounded-xl bg-espresso px-5 py-2.5 text-sm font-semibold text-paper hover:bg-rust"
              >
                Reset Search &amp; Filters
              </button>
            </>
          ) : (
            <>
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-butter-soft text-rust">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="font-display text-2xl font-semibold text-espresso">
                No recipes yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-espresso-soft">
                Import a favorite from a link, cookbook photo, or pasted text—or write one from
                scratch.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  to="/recipes/import"
                  className="inline-flex items-center gap-2 rounded-xl bg-rust px-5 py-2.5 text-sm font-semibold text-paper hover:bg-rust-dark"
                >
                  <Sparkles className="h-4 w-4" />
                  Import with AI
                </Link>
                <Link
                  to="/recipes/new"
                  className="inline-flex items-center gap-2 rounded-xl border border-border-warm bg-paper px-5 py-2.5 text-sm font-semibold text-espresso hover:bg-cream-deep"
                >
                  <PenLine className="h-4 w-4" />
                  Write Manually
                </Link>
              </div>
            </>
          )}
        </section>
      ) : (
        /* Editorial Recipe Card Grid */
        <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {recipes.map((recipe) => {
            const totalTime = formatTotalTime(recipe.prepTimeMin, recipe.cookTimeMin)
            return (
              <Link
                key={recipe.id}
                to="/recipes/$recipeId"
                params={{ recipeId: recipe.id }}
                className="recipe-paper group flex flex-col overflow-hidden rounded-3xl transition duration-200 hover:-translate-y-0.5 hover:border-rust/40"
              >
                {recipe.heroPhoto ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-cream-deep">
                    <img
                      src={`/api/uploads/${recipe.heroPhoto.thumbPath}`}
                      alt={recipe.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {recipe.altitudeEnabled && (
                      <span
                        title="Altitude adjustment"
                        aria-label="Altitude adjustment"
                        className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-paper/90 text-alpine shadow-xs backdrop-blur-xs"
                      >
                        <Mountain className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                ) : (
                  /* Warm typographic fallback card */
                  <div className="relative flex aspect-[16/10] flex-col justify-between bg-gradient-to-br from-butter-soft via-cream to-cream-deep p-5">
                    <div className="flex items-center justify-between">
                      <span className="h-1 w-10 rounded-full bg-rust/70" />
                      {recipe.altitudeEnabled && (
                        <span
                          title="Altitude adjustment"
                          aria-label="Altitude adjustment"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-alpine-soft text-alpine"
                        >
                          <Mountain className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="font-display text-2xl font-semibold leading-snug text-espresso transition group-hover:text-rust">
                      {recipe.title}
                    </div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-espresso-muted">
                      {recipe.panSize || `Serves ${recipe.servings}`}
                    </div>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                  {recipe.heroPhoto && (
                    <h2 className="font-display text-xl font-semibold leading-snug text-espresso transition group-hover:text-rust">
                      {recipe.title}
                    </h2>
                  )}

                  {recipe.description && (
                    <p
                      className={cn(
                        'line-clamp-2 text-sm leading-relaxed text-espresso-soft',
                        recipe.heroPhoto && 'mt-1.5',
                      )}
                    >
                      {recipe.description}
                    </p>
                  )}

                  <div className="mt-auto pt-4">
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-medium text-espresso-muted">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-rust" />
                        Serves {recipe.servings}
                      </span>
                      {totalTime && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-rust" />
                          {totalTime}
                        </span>
                      )}
                      {recipe.commentCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5 text-sage" />
                          {recipe.commentCount}
                        </span>
                      )}
                    </div>

                    {recipe.tags.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {recipe.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag.id}
                            className="rounded-full bg-cream px-2 py-0.5 text-[11px] font-medium text-espresso-soft"
                          >
                            #{tag.name}
                          </span>
                        ))}
                        {recipe.tags.length > 4 && (
                          <span className="px-1 text-[11px] text-espresso-muted">
                            +{recipe.tags.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            )
          })}
        </section>
      )}
    </div>
  )
}
