import React, { useEffect, useRef, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Check,
  Clock,
  GitFork,
  Heart,
  Loader2,
  Martini,
  MessageSquare,
  Mountain,
  PenLine,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { z } from 'zod'
import { getHomeAiContextFn, listRecipesFn } from '@/server/fns'
import type { RecipeSort } from '@/server/recipes'
import {
  ALLERGEN_DEFINITIONS,
  getAllergenShortLabel,
  normalizeAllergens,
} from '@/lib/allergens'
import type { AllergenKey, RecipeSummary, RecipeType, Tag } from '@/lib/types'
import { formatCompactYield } from '@/lib/scaling'
import { cn, formatTotalTime } from '@/lib/utils'
import { FavoriteButton } from '@/components/FavoriteButton'
import { useAppContext } from '@/components/AppContext'
import { IngredientsPeekPopover } from '@/components/IngredientsPeekPopover'
import { RecipeHeroImage } from '@/components/RecipeHeroImage'
import { CardTagList } from '@/components/TagsPeekPopover'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const MAX_VISIBLE_TAGS = 8

type TypeFilter = 'all' | RecipeType

const HomeSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  tag: z.string().optional().catch(undefined),
  type: z.enum(['all', 'food', 'drink']).optional().catch(undefined),
  exclude: z.string().optional().catch(undefined),
  sort: z.enum(['recent', 'alpha']).optional().catch(undefined),
})

export const Route = createFileRoute('/_app/')({
  validateSearch: (search) => HomeSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({
    q: search.q,
    tag: search.tag,
    type: search.type,
    exclude: search.exclude,
    sort: search.sort,
  }),
  loader: async ({ deps }) => {
    const excludeList = deps.exclude ? normalizeAllergens(deps.exclude) : []
    return listRecipesFn({
      data: {
        q: deps.q,
        tags: deps.tag ? [deps.tag] : undefined,
        recipeType: deps.type && deps.type !== 'all' ? deps.type : undefined,
        excludeAllergens: excludeList.length > 0 ? excludeList : undefined,
        sort: deps.sort,
      },
    })
  },
  component: HomePage,
})

function HomePage() {
  const initialData = Route.useLoaderData()
  const searchParams = Route.useSearch()
  const { userProfile, favoritesReady, setLivePageContext, setAiConfigured } = useAppContext()

  const [query, setQuery] = useState(searchParams.q ?? '')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(searchParams.type ?? 'all')
  const [selectedTags, setSelectedTags] = useState<string[]>(
    searchParams.tag ? [searchParams.tag] : [],
  )
  const [excludedAllergens, setExcludedAllergens] = useState<AllergenKey[]>(() =>
    searchParams.exclude ? normalizeAllergens(searchParams.exclude) : [],
  )
  const [showAllTags, setShowAllTags] = useState(false)
  const [sort, setSort] = useState<RecipeSort>(searchParams.sort ?? 'recent')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [allRecipes, setRecipes] = useState<RecipeSummary[]>(initialData.recipes)
  const [allTags, setAllTags] = useState<Tag[]>(initialData.allTags)
  const [loading, setLoading] = useState(false)
  const loadingFavorites = favoritesOnly && !favoritesReady
  const recipes = favoritesOnly
    ? allRecipes.filter((recipe) => favoritesReady && userProfile.favoriteRecipeIds.includes(recipe.id))
    : allRecipes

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

  useEffect(() => {
    if (searchParams.type && searchParams.type !== typeFilter) {
      setTypeFilter(searchParams.type)
    }
  }, [searchParams.type])

  // Populate Sue home context once on mount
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
  }, [setLivePageContext])

  // Instant FTS5 search, type filter & multi-tag filter (skip redundant initial mount fetch
  // already served by route loader, and guard against out-of-order responses).
  const isFirstSearchEffectRef = useRef(true)
  const searchReqIdRef = useRef(0)
  useEffect(() => {
    if (isFirstSearchEffectRef.current) {
      isFirstSearchEffectRef.current = false
      return
    }
    const reqId = ++searchReqIdRef.current
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await listRecipesFn({
          data: {
            q: query.trim() || undefined,
            tags: selectedTags.length > 0 ? selectedTags : undefined,
            recipeType: typeFilter === 'all' ? undefined : typeFilter,
            excludeAllergens: excludedAllergens.length > 0 ? excludedAllergens : undefined,
            sort: query.trim() ? undefined : sort,
          },
        })
        if (reqId !== searchReqIdRef.current) return
        setRecipes(res.recipes)
        setAllTags(res.allTags)
      } finally {
        if (reqId === searchReqIdRef.current) {
          setLoading(false)
        }
      }
    }, 140)
    return () => clearTimeout(timer)
  }, [query, selectedTags, typeFilter, excludedAllergens, sort])

  const handleTypeChange = (next: TypeFilter) => {
    setTypeFilter(next)
    setSelectedTags([])
    setShowAllTags(false)
  }

  const toggleTag = (tagName: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName],
    )
  }

  const toggleExcludedAllergen = (key: AllergenKey) => {
    setExcludedAllergens((prev) =>
      normalizeAllergens(
        prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
      ),
    )
  }

  const profileAllergens = userProfile.avoidAllergens
  const allProfileApplied =
    profileAllergens.length > 0 &&
    profileAllergens.every((a) => excludedAllergens.includes(a))

  const toggleMyRestrictions = () => {
    if (profileAllergens.length === 0) return
    if (allProfileApplied) {
      setExcludedAllergens((prev) => prev.filter((a) => !profileAllergens.includes(a)))
    } else {
      setExcludedAllergens((prev) => normalizeAllergens([...prev, ...profileAllergens]))
    }
  }

  // Show top tags by usage (always keeping any selected tags visible)
  const visibleTags = showAllTags
    ? allTags
    : [
        ...allTags.filter((t) => selectedTags.includes(t.name)),
        ...allTags.filter((t) => !selectedTags.includes(t.name)),
      ].slice(0, Math.max(MAX_VISIBLE_TAGS, selectedTags.length))

  const hiddenTagCount = Math.max(0, allTags.length - visibleTags.length)
  const hasFilters = Boolean(
    query.trim() ||
      selectedTags.length > 0 ||
      typeFilter !== 'all' ||
      excludedAllergens.length > 0 || favoritesOnly,
  )

  const searchPlaceholder =
    typeFilter === 'drink'
      ? 'Search cocktails, spirits ("bourbon"), juices, garnishes, or notes…'
      : typeFilter === 'food'
        ? 'Search dishes, ingredients ("jiffy", "sour cream"), tags, or notes…'
        : 'Search food & drinks, ingredients ("bourbon", "sour cream"), tags, or notes…'

  const headingText =
    typeFilter === 'drink'
      ? 'What are we pouring tonight?'
      : typeFilter === 'food'
        ? 'What are we cooking up today?'
        : 'What are we making today?'

  return (
    <div className="space-y-6">
      {/* Search Bar & Controls */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-espresso sm:text-3xl">
            {headingText}
          </h1>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            {/* All / Food / Drinks Filter */}
            <div
              className="inline-flex items-center gap-0.5 rounded-full border border-border-warm bg-cream/70 p-1"
              role="group"
              aria-label="Filter by recipe type"
            >
              {(
                [
                  ['all', 'All', null],
                  ['food', 'Food', UtensilsCrossed],
                  ['drink', 'Drinks', Martini],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleTypeChange(key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition',
                    typeFilter === key
                      ? 'bg-rust text-paper shadow-xs'
                      : 'text-espresso-soft hover:text-espresso',
                  )}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={favoritesOnly}
              aria-label="Favorites"
              title="Favorites"
              disabled={!favoritesReady}
              onClick={() => setFavoritesOnly((prev) => !prev)}
              className={cn(
                'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-50',
                favoritesOnly ? 'border-rust bg-rust-soft text-rust' : 'border-border-warm bg-cream/70 text-espresso-soft hover:border-rust/40',
              )}
            >
              <Heart className={cn('h-4 w-4', favoritesOnly && 'fill-current')} />
            </button>

            {/* Sort selector */}
            {query.trim() ? (
              <span className="rounded-full bg-cream/70 px-3 py-1.5 text-xs font-semibold text-espresso-muted">
                Best match
              </span>
            ) : (
              <div className="flex items-center gap-1 rounded-full border border-border-warm bg-cream/70 p-1">
                {(
                  [
                    ['recent', 'Recent'],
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
            )}

            {/* Opt-in Allergen / Dietary Filter Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Filter recipes by allergens"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                    excludedAllergens.length > 0
                      ? 'border-rust bg-rust-soft text-rust shadow-2xs'
                      : 'border-border-warm bg-cream/70 text-espresso-soft hover:border-rust/40 hover:text-espresso',
                  )}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Filter</span>
                  {excludedAllergens.length > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rust px-1 text-[10px] font-bold text-paper">
                      {excludedAllergens.length}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="font-display text-base font-semibold text-espresso">
                    Allergen Filters
                  </span>
                  {excludedAllergens.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExcludedAllergens([])}
                      className="cursor-pointer text-xs font-semibold text-rust hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {profileAllergens.length > 0 ? (
                  <button
                    type="button"
                    onClick={toggleMyRestrictions}
                    className={cn(
                      'mb-3 flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition',
                      allProfileApplied
                        ? 'border-rust bg-rust-soft text-rust'
                        : 'border-border-warm bg-cream/65 text-espresso hover:border-rust/40',
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      Use my restrictions ({profileAllergens.length})
                    </span>
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current">
                      {allProfileApplied && <Check className="h-2.5 w-2.5" />}
                    </span>
                  </button>
                ) : (
                  <Link
                    to="/settings"
                    className="mb-3 block rounded-xl border border-dashed border-border-warm bg-cream/45 px-3 py-2 text-[11px] font-medium text-espresso-muted transition hover:border-rust/40 hover:text-rust"
                  >
                    Set your dietary restrictions in Settings &rarr;
                  </Link>
                )}

                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                  Exclude recipes containing
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALLERGEN_DEFINITIONS.map((def) => {
                    const checked = excludedAllergens.includes(def.key)
                    return (
                      <label
                        key={def.key}
                        className={cn(
                          'flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition select-none',
                          checked
                            ? 'border-rust bg-rust-soft text-rust'
                            : 'border-border-warm bg-cream/40 text-espresso-soft hover:border-rust/35 hover:text-espresso',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExcludedAllergen(def.key)}
                          className="h-3.5 w-3.5 rounded accent-rust"
                        />
                        <span className="truncate">{def.shortLabel}</span>
                      </label>
                    )
                  })}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Instant FTS5 Search Input */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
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

        {/* Active Allergen Exclusion Chips */}
        {excludedAllergens.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
              Excluding:
            </span>
            {excludedAllergens.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleExcludedAllergen(key)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rust/40 bg-rust-soft px-2.5 py-0.5 text-xs font-semibold text-rust transition hover:bg-rust hover:text-paper"
                aria-label={`Remove ${getAllergenShortLabel(key)} exclusion`}
              >
                <span>No {getAllergenShortLabel(key)}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setExcludedAllergens([])}
              className="ml-1 cursor-pointer text-xs font-medium text-rust hover:underline"
            >
              Clear exclusions
            </button>
          </div>
        )}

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
          {loading || loadingFavorites ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {loadingFavorites ? 'Loading favorites…' : 'Searching…'}
            </span>
          ) : (
            `${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'}${hasFilters ? ' matching' : ''}`
          )}
        </span>
      </div>

      {/* Empty States */}
      {loadingFavorites ? (
        <section className="recipe-paper rounded-3xl px-6 py-12 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-rust" />
          <p className="mt-3 text-sm text-espresso-muted">Loading your favorites…</p>
        </section>
      ) : recipes.length === 0 ? (
        <section className="recipe-paper rounded-3xl px-6 py-12 text-center">
          {hasFilters ? (
            <>
              <h2 className="font-display text-2xl font-semibold text-espresso">
                {favoritesOnly && !query.trim() && selectedTags.length === 0 && excludedAllergens.length === 0 && typeFilter === 'all' ? 'No favorites yet' : 'No matching recipes'}
              </h2>
              <p className="mt-2 text-sm text-espresso-muted">
                {favoritesOnly ? 'Save recipes using the heart button, or clear your filters to see more recipes.' : 'Try a different ingredient or clear your active tag filters.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setSelectedTags([])
                  setExcludedAllergens([])
                  setTypeFilter('all')
                  setFavoritesOnly(false)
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
                Import a favorite from pasted text or a cookbook photo—or write one from scratch.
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
            const isDrink = recipe.recipeType === 'drink'
            const yieldLabel = formatCompactYield(recipe.servings, recipe.servingsUnit)
            return (
              <article
                key={recipe.id}
                className="recipe-paper group relative isolate flex flex-col overflow-hidden rounded-3xl transition duration-200 hover:-translate-y-0.5 hover:border-rust/40 focus-within:border-rust/50 focus-within:ring-2 focus-within:ring-rust/25"
              >
                {recipe.heroPhoto ? (
                  <RecipeHeroImage
                    src={`/api/uploads/${recipe.heroPhoto.thumbPath}`}
                    alt={recipe.title}
                    variant="card"
                    loading="lazy"
                  >
                    {isDrink && (
                      <span
                        title="Drink recipe"
                        className="absolute left-2.5 top-2.5 z-20 inline-flex items-center gap-1 rounded-full bg-paper/90 px-2.5 py-1 text-[11px] font-semibold text-rust shadow-xs backdrop-blur-xs"
                      >
                        <Martini className="h-3 w-3" />
                        Drink
                      </span>
                    )}
                    {!isDrink && recipe.altitudeEnabled && (
                      <span
                        title="Altitude adjustment"
                        aria-label="Altitude adjustment"
                        className="absolute right-2.5 top-2.5 z-20 inline-flex h-7 w-7 items-center justify-center rounded-full bg-paper/90 text-alpine shadow-xs backdrop-blur-xs"
                      >
                        <Mountain className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </RecipeHeroImage>
                ) : (
                  /* Warm typographic fallback card */
                  <div
                    className={cn(
                      'flex aspect-[16/10] flex-col justify-between p-5',
                      isDrink
                        ? 'bg-gradient-to-br from-rust-soft via-cream to-butter-soft'
                        : 'bg-gradient-to-br from-butter-soft via-cream to-cream-deep',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      {isDrink ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-paper/80 px-2.5 py-0.5 text-[11px] font-semibold text-rust">
                          <Martini className="h-3 w-3" />
                          Drink
                        </span>
                      ) : (
                        <span className="h-1 w-10 rounded-full bg-rust/70" />
                      )}
                      {!isDrink && recipe.altitudeEnabled && (
                        <span
                          title="Altitude adjustment"
                          aria-label="Altitude adjustment"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-alpine-soft text-alpine"
                        >
                          <Mountain className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <h2 className="line-clamp-3 break-words font-display text-xl font-semibold leading-snug text-espresso transition group-hover:text-rust sm:text-2xl">
                      <Link
                        to="/recipes/$recipeId"
                        params={{ recipeId: recipe.id }}
                        search={recipe.matchedRemix ? { remix: recipe.matchedRemix.id } : {}}
                        className="after:absolute after:inset-0 after:z-10 after:content-[''] focus:outline-none"
                      >
                        {recipe.title}
                      </Link>
                    </h2>
                    <div className="truncate text-[11px] font-medium uppercase tracking-wider text-espresso-muted">
                      {recipe.panSize || yieldLabel}
                    </div>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  {recipe.heroPhoto && (
                    <h2 className="break-words font-display text-xl font-semibold leading-snug text-espresso transition group-hover:text-rust">
                      <Link
                        to="/recipes/$recipeId"
                        params={{ recipeId: recipe.id }}
                        search={recipe.matchedRemix ? { remix: recipe.matchedRemix.id } : {}}
                        className="after:absolute after:inset-0 after:z-10 after:content-[''] focus:outline-none"
                      >
                        {recipe.title}
                      </Link>
                    </h2>
                  )}

                  {recipe.description && (
                    <p
                      className={cn(
                        'line-clamp-4 break-words text-sm leading-relaxed text-espresso-soft',
                        recipe.heroPhoto && 'mt-1.5',
                      )}
                    >
                      {recipe.description}
                    </p>
                  )}

                  {recipe.matchedRemix && (
                    <div className="mt-2 inline-flex max-w-full w-fit items-center gap-1 rounded-full border border-plum/25 bg-plum-soft px-2.5 py-0.5 text-[11px] font-semibold text-plum">
                      <GitFork className="h-3 w-3 shrink-0" />
                      <span className="truncate">Matched in {recipe.matchedRemix.remixLabel}</span>
                    </div>
                  )}

                  <div className="mt-auto pt-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-espresso-muted">
                      {recipe.ingredients.length > 0 && (
                        <div className="relative z-20 shrink-0">
                          <IngredientsPeekPopover
                            recipeTitle={recipe.title}
                            recipeType={recipe.recipeType}
                            yieldLabel={yieldLabel}
                            ingredients={recipe.ingredients}
                          />
                        </div>
                      )}
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        {isDrink ? (
                          <Martini className="h-3.5 w-3.5 text-rust" />
                        ) : (
                          <Users className="h-3.5 w-3.5 text-rust" />
                        )}
                        {yieldLabel}
                      </span>
                      {totalTime && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock className="h-3.5 w-3.5 text-rust" />
                          {totalTime}
                        </span>
                      )}
                      {recipe.commentCount > 0 && (
                        <span
                          title={`${recipe.commentCount} ${recipe.commentCount === 1 ? 'note' : 'notes'}`}
                          className="inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <MessageSquare className="h-3.5 w-3.5 text-sage" />
                          {recipe.commentCount}
                        </span>
                      )}
                      {recipe.remixCount > 0 && (
                        <span
                          title={`${recipe.remixCount} ${recipe.remixCount === 1 ? 'remix' : 'remixes'}`}
                          className="inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <GitFork className="h-3.5 w-3.5 text-plum" />
                          {recipe.remixCount}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {recipe.tags.length > 0 && (
                          <CardTagList recipeTitle={recipe.title} tags={recipe.tags} maxLines={1} />
                        )}
                      </div>
                      <FavoriteButton recipeId={recipe.id} />
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </section>
      )}
    </div>
  )
}
