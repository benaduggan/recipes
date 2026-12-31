import React, { useEffect, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  GitFork,
  Martini,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
  Scale,
  Sparkles,
  Users,
  UtensilsCrossed,
  ExternalLink,
} from 'lucide-react'
import {
  getAllergenShortLabel,
  suggestAllergensFromIngredients,
} from '@/lib/allergens'
import type { AllergenKey, MeasureMode, Photo, Recipe } from '@/lib/types'
import { resolveCookingDefaults, type CookingDefaults, type CookingState } from '@/lib/share-settings'
import type { RemixDiffSummary } from '@/lib/remix-diff'
import { formatIngredientForDisplay } from '@/lib/density'
import {
  computeMultiplierFromServings,
  formatMultiplier,
  formatServingsCount,
  formatYieldUnit,
} from '@/lib/scaling'
import { formatMinutes, formatTotalTime, cn } from '@/lib/utils'
import { formatRecipePlainText } from '@/lib/plain-text'
import { Lightbox, type LightboxPhoto } from './Lightbox'
import { RecipeHeroImage } from './RecipeHeroImage'

const FOOD_SCALE_PRESETS = [0.5, 1, 1.5, 2, 3]
const DRINK_SCALE_PRESETS = [1, 2, 4, 6]

export type { CookingState } from '@/lib/share-settings'

export interface RemixBannerInfo {
  label: string
  note: string | null
  authorName: string
  diff: RemixDiffSummary
}

interface RecipeCardViewProps {
  recipe: Recipe
  fallbackHeroPhoto?: Photo | null
  remixBanner?: RemixBannerInfo | null
  altitudeFt: number
  defaultHighAltitudeOn?: boolean
  cookingDefaults?: CookingDefaults
  persistChecklist?: boolean
  isPublicShare?: boolean
  shareToken?: string
  viewerAvoidAllergens?: AllergenKey[]
  onAskSueAboutAllergens?: (conflicting: AllergenKey[]) => void
  onCookingStateChange?: (state: CookingState) => void
  onPromoteToHero?: (photoId: string) => void
  headerActions?: React.ReactNode
}

interface ChecklistPersistence {
  ingredients: string[]
  steps: string[]
}

export function RecipeCardView({
  recipe,
  fallbackHeroPhoto = null,
  remixBanner = null,
  altitudeFt,
  defaultHighAltitudeOn = false,
  cookingDefaults,
  persistChecklist = true,
  isPublicShare = false,
  shareToken,
  viewerAvoidAllergens = [],
  onAskSueAboutAllergens,
  onCookingStateChange,
  onPromoteToHero,
  headerActions,
}: RecipeCardViewProps) {
  const isDrink = recipe.recipeType === 'drink'
  const scalePresets = isDrink ? DRINK_SCALE_PRESETS : FOOD_SCALE_PRESETS

  const initialCooking = resolveCookingDefaults(recipe.recipeType, cookingDefaults, defaultHighAltitudeOn)
  const [multiplier, setMultiplier] = useState(initialCooking.multiplier)
  const [customMultText, setCustomMultText] = useState(String(Number(initialCooking.multiplier.toFixed(2))))
  const [targetServingsText, setTargetServingsText] = useState(
    String(Math.max(1, Math.round(recipe.servings * initialCooking.multiplier))),
  )
  const [measureMode, setMeasureMode] = useState<MeasureMode>(initialCooking.measureMode)
  const [highAltitude, setHighAltitude] = useState(initialCooking.highAltitude)
  const [checkedIngredients, setCheckedIngredients] = useState<Set<string>>(new Set())
  const [checkedSteps, setCheckedSteps] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [showRemixDiff, setShowRemixDiff] = useState(false)

  // Reset mode when switching recipes or between food/drink
  useEffect(() => {
    setMultiplier(initialCooking.multiplier)
    setCustomMultText(String(Number(initialCooking.multiplier.toFixed(2))))
    setTargetServingsText(String(Math.max(1, Math.round(recipe.servings * initialCooking.multiplier))))
    setMeasureMode(initialCooking.measureMode)
    setHighAltitude(initialCooking.highAltitude)
  }, [recipe.id, recipe.servings, initialCooking.multiplier, initialCooking.measureMode, initialCooking.highAltitude])

  const storageKey = `checklist:${isPublicShare ? 'share' : 'app'}:${recipe.id}`

  // Shared links start a fresh checklist, independently of the viewer's normal recipe progress.
  useEffect(() => {
    if (!persistChecklist) {
      setCheckedIngredients(new Set())
      setCheckedSteps(new Set())
      return
    }
    try {
      const raw = window.sessionStorage.getItem(storageKey)
      if (!raw) {
        setCheckedIngredients(new Set())
        setCheckedSteps(new Set())
        return
      }
      const parsed = JSON.parse(raw) as ChecklistPersistence
      setCheckedIngredients(new Set(Array.isArray(parsed.ingredients) ? parsed.ingredients : []))
      setCheckedSteps(new Set(Array.isArray(parsed.steps) ? parsed.steps : []))
    } catch {
      // ignore storage errors
    }
  }, [storageKey, persistChecklist])

  // Persist checklist state on change
  const saveChecklist = (nextIng: Set<string>, nextSteps: Set<string>) => {
    if (!persistChecklist) return
    try {
      const payload: ChecklistPersistence = {
        ingredients: Array.from(nextIng),
        steps: Array.from(nextSteps),
      }
      window.sessionStorage.setItem(storageKey, JSON.stringify(payload))
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    onCookingStateChange?.({ multiplier, measureMode, highAltitude })
  }, [multiplier, measureMode, highAltitude, onCookingStateChange])

  const photoSrc = (photo: Photo, thumb = false) => {
    if (isPublicShare && shareToken) {
      return `/api/share-media/${encodeURIComponent(shareToken)}/${encodeURIComponent(photo.id)}${thumb ? '?size=thumb' : ''}`
    }
    return `/api/uploads/${thumb ? photo.thumbPath : photo.filePath}`
  }

  const heroPhoto = useMemo(() => {
    if (recipe.heroPhotoId) {
      const match = recipe.photos.find((p) => p.id === recipe.heroPhotoId)
      if (match) return match
    }
    return recipe.photos[0] ?? fallbackHeroPhoto ?? null
  }, [recipe.heroPhotoId, recipe.photos, fallbackHeroPhoto])

  const lightboxPhotos: LightboxPhoto[] = useMemo(() => {
    const base =
      recipe.photos.length > 0
        ? recipe.photos
        : fallbackHeroPhoto
          ? [fallbackHeroPhoto]
          : []
    return base.map((p) => ({
      id: p.id,
      src: photoSrc(p, false),
      caption: p.caption,
      uploadedBy: isPublicShare ? undefined : p.uploadedBy,
      isHero: p.id === (recipe.heroPhotoId ?? heroPhoto?.id),
    }))
  }, [recipe.photos, fallbackHeroPhoto, recipe.heroPhotoId, heroPhoto, isPublicShare, shareToken])

  const hasAltitudeData =
    !isDrink &&
    Boolean(
      recipe.altitudeEnabled ||
        recipe.altitudeTempF ||
        recipe.altitudeCookTimeNote ||
        recipe.altitudeNotes ||
        recipe.ingredients.some((i) => i.altitudeNote),
    )

  const applyMultiplier = (next: number) => {
    const clamped = Math.min(50, Math.max(0.1, next))
    setMultiplier(clamped)
    setCustomMultText(String(Number(clamped.toFixed(2))))
    setTargetServingsText(String(Math.max(1, Math.round(recipe.servings * clamped))))
  }

  const scaledServingsNumber = recipe.servings * multiplier
  const wholeServings = Math.max(1, Math.round(scaledServingsNumber))
  const maxWholeServings = Math.min(500, Math.max(1, Math.round(recipe.servings * 50)))
  const handleTargetServingsChange = (target: number) => {
    if (!Number.isFinite(target) || target < 1) return
    const whole = Math.min(maxWholeServings, Math.max(1, Math.round(target)))
    const nextMult = computeMultiplierFromServings(recipe.servings, whole)
    setMultiplier(nextMult)
    setCustomMultText(String(Number(nextMult.toFixed(2))))
    setTargetServingsText(String(whole))
  }

  const toggleIngredient = (id: string) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      saveChecklist(next, checkedSteps)
      return next
    })
  }

  const toggleStep = (id: string) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      saveChecklist(checkedIngredients, next)
      return next
    })
  }

  const resetIngredientChecks = () => {
    const empty = new Set<string>()
    setCheckedIngredients(empty)
    saveChecklist(empty, checkedSteps)
  }

  const resetStepChecks = () => {
    const empty = new Set<string>()
    setCheckedSteps(empty)
    saveChecklist(checkedIngredients, empty)
  }

  const handleCopyRecipe = async () => {
    const text = formatRecipePlainText(recipe, {
      multiplier,
      measureMode,
      highAltitude,
      altitudeFt,
    })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } catch {
      // ignore clipboard permission / non-HTTPS errors
    }
  }

  const activeOvenTemp =
    !isDrink && highAltitude && recipe.altitudeTempF ? recipe.altitudeTempF : recipe.ovenTempF
  const showOvenTemp = !isDrink && Boolean(activeOvenTemp || recipe.altitudeTempF)
  const totalTime = formatTotalTime(recipe.prepTimeMin, recipe.cookTimeMin)
  const scaledYieldUnit = formatYieldUnit(recipe.servingsUnit, scaledServingsNumber)

  const formattedIngredients = useMemo(
    () =>
      recipe.ingredients.map((ing) => ({
        ing,
        fmt: formatIngredientForDisplay(ing, multiplier, measureMode, {
          recipeType: recipe.recipeType,
        }),
      })),
    [recipe.ingredients, recipe.recipeType, multiplier, measureMode],
  )

  const hasEstimatedWeights =
    (measureMode === 'grams' || measureMode === 'ounces') &&
    formattedIngredients.some((item) => item.fmt.isEstimatedWeight)

  const noteParagraphs = useMemo(
    () =>
      recipe.notes
        ? recipe.notes
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean)
        : [],
    [recipe.notes],
  )

  const allergenConflicts = useMemo(() => {
    if (isPublicShare || viewerAvoidAllergens.length === 0) {
      return {
        confirmed: [] as AllergenKey[],
        suspected: [] as Array<{ allergen: AllergenKey; matchedIngredients: string[] }>,
      }
    }
    const avoidSet = new Set(viewerAvoidAllergens)
    const confirmed = recipe.allergens.filter((a) => avoidSet.has(a))
    const suspected =
      !recipe.allergensReviewed && confirmed.length === 0
        ? suggestAllergensFromIngredients(recipe.ingredients).filter((d) =>
            avoidSet.has(d.allergen),
          )
        : []
    return { confirmed, suspected }
  }, [
    isPublicShare,
    viewerAvoidAllergens,
    recipe.allergens,
    recipe.allergensReviewed,
    recipe.ingredients,
  ])

  const allConflictingAllergens = useMemo(
    () =>
      allergenConflicts.confirmed.length > 0
        ? allergenConflicts.confirmed
        : allergenConflicts.suspected.map((s) => s.allergen),
    [allergenConflicts],
  )

  return (
    <article className="recipe-paper overflow-hidden rounded-3xl">
      {/* Hero Banner */}
      {heroPhoto ? (
        <RecipeHeroImage
          src={photoSrc(heroPhoto, false)}
          backdropSrc={photoSrc(heroPhoto, true)}
          alt={recipe.title}
          variant="hero"
          onClick={() => {
            const idx = recipe.photos.findIndex((p) => p.id === heroPhoto.id)
            setLightboxIndex(idx >= 0 ? idx : 0)
          }}
        >
          {recipe.photos.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setLightboxIndex(0)
              }}
              className="absolute bottom-3 right-3 z-20 cursor-pointer rounded-full bg-espresso/80 px-3 py-1.5 text-xs font-medium text-cream shadow-sm backdrop-blur-xs transition hover:bg-espresso"
            >
              {recipe.photos.length} photos
            </button>
          )}
        </RecipeHeroImage>
      ) : (
        <div className="h-3 w-full bg-gradient-to-r from-butter via-rust/75 to-butter/80" />
      )}

      {/* Editorial Header */}
      <div className="border-b border-border-warm px-4 py-5 sm:px-8 sm:py-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 flex-1">
            {(isDrink || recipe.tags.length > 0) && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                {isDrink && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rust/30 bg-rust-soft px-2.5 py-0.5 text-xs font-semibold text-rust">
                    <Martini className="h-3 w-3" />
                    Drink
                  </span>
                )}
                {recipe.tags.map((tag) =>
                  isPublicShare ? (
                    <span
                      key={tag.id}
                      className="rounded-full border border-border-warm bg-cream px-2.5 py-0.5 text-xs font-medium text-espresso-soft"
                    >
                      #{tag.name}
                    </span>
                  ) : (
                    <Link
                      key={tag.id}
                      to="/"
                      search={{ tag: tag.name, type: isDrink ? 'drink' : undefined }}
                      className="rounded-full border border-border-warm bg-cream px-2.5 py-0.5 text-xs font-medium text-espresso-soft transition hover:border-rust/40 hover:bg-butter-soft hover:text-espresso"
                    >
                      #{tag.name}
                    </Link>
                  ),
                )}
              </div>
            )}

            <h1 className="break-words font-display text-3xl font-semibold tracking-tight text-espresso sm:text-4xl">
              {recipe.title}
            </h1>

            {recipe.description && (
              <p className="mt-2.5 max-w-2xl break-words text-base leading-relaxed text-espresso-soft">
                {recipe.description}
              </p>
            )}

            {recipe.allergens.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                  Contains:
                </span>
                {recipe.allergens.map((key) => {
                  const matchesProfile = !isPublicShare && viewerAvoidAllergens.includes(key)
                  return (
                    <span
                      key={key}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                        matchesProfile
                          ? 'border-rust/45 bg-rust-soft text-rust'
                          : 'border-border-warm bg-cream/75 text-espresso-soft',
                      )}
                    >
                      {matchesProfile && <AlertTriangle className="h-3 w-3" />}
                      {getAllergenShortLabel(key)}
                    </span>
                  )
                })}
              </div>
            )}

            {allConflictingAllergens.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-rust/30 bg-rust-soft/65 px-4 py-3 text-xs text-espresso">
                <div className="flex min-w-0 items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rust" />
                  <div className="min-w-0">
                    {allergenConflicts.confirmed.length > 0 ? (
                      <span>
                        Conflicts with your dietary profile:{' '}
                        <strong className="font-semibold text-rust">
                          {allergenConflicts.confirmed.map(getAllergenShortLabel).join(', ')}
                        </strong>
                        .
                      </span>
                    ) : (
                      <span>
                        Ingredients may contain{' '}
                        <strong className="font-semibold text-rust">
                          {allergenConflicts.suspected
                            .map(
                              (s) =>
                                `${getAllergenShortLabel(s.allergen)} (${s.matchedIngredients.slice(0, 2).join(', ')})`,
                            )
                            .join(', ')}
                        </strong>{' '}
                        <span className="text-espresso-muted">(allergens not yet reviewed)</span>.
                      </span>
                    )}
                  </div>
                </div>
                {onAskSueAboutAllergens && (
                  <button
                    type="button"
                    onClick={() => onAskSueAboutAllergens(allConflictingAllergens)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-espresso px-3 py-1.5 text-[11px] font-semibold text-paper transition hover:bg-rust"
                  >
                    <ChefHat className="h-3.5 w-3.5 text-butter" />
                    Ask Sue for swaps
                  </button>
                )}
              </div>
            )}

            {remixBanner && (
              <div className="mt-4 rounded-2xl border border-plum/25 bg-plum-soft/70 px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-plum px-2.5 py-0.5 text-[11px] font-semibold text-paper">
                      <GitFork className="h-3 w-3" />
                      {remixBanner.label}
                    </span>
                    <span className="text-xs text-espresso-muted">
                      Remixed by <strong className="font-medium text-espresso">{remixBanner.authorName}</strong>
                    </span>
                  </div>

                  {remixBanner.diff.details.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowRemixDiff((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-plum transition hover:bg-paper/80"
                    >
                      {showRemixDiff ? 'Hide diff' : 'Compare to Original'}
                      {showRemixDiff ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {remixBanner.note && (
                  <p className="mt-2 text-sm leading-relaxed text-espresso">
                    {remixBanner.note}
                  </p>
                )}

                {remixBanner.diff.chips.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {remixBanner.diff.chips.map((chip) => (
                      <span
                        key={chip}
                        className="rounded-full border border-plum/20 bg-paper/90 px-2.5 py-0.5 text-[11px] font-semibold text-espresso-soft"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                )}

                {showRemixDiff && remixBanner.diff.details.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-plum/15 pt-2.5 text-xs text-espresso-soft">
                    {remixBanner.diff.details.map((d, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span
                          className={cn(
                            'mt-1 h-1.5 w-1.5 shrink-0 rounded-full',
                            d.kind === 'added'
                              ? 'bg-sage'
                              : d.kind === 'removed'
                                ? 'bg-rust'
                                : 'bg-plum',
                          )}
                        />
                        <span>{d.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-espresso-muted">
              {!isPublicShare && (
                <span>
                  Added by <strong className="font-medium text-espresso-soft">{recipe.createdBy}</strong>
                  {recipe.updatedBy !== recipe.createdBy && (
                    <>
                      {' '}
                      · Edited by{' '}
                      <strong className="font-medium text-espresso-soft">{recipe.updatedBy}</strong>
                    </>
                  )}
                </span>
              )}
              {recipe.sourceUrl && (
                <a
                  href={recipe.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-rust hover:underline"
                >
                  Original source <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {headerActions && (
            <div className="flex max-w-full flex-wrap items-center gap-2 md:shrink-0 md:justify-end">
              {headerActions}
            </div>
          )}
        </div>

        {/* Metadata Strip */}
        <div
          className={cn(
            'mt-6 grid grid-cols-2 gap-2.5',
            showOvenTemp ? 'sm:grid-cols-4' : 'sm:grid-cols-3',
          )}
        >
          <div className="rounded-2xl border border-border-warm bg-cream/70 px-3.5 py-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
              {isDrink ? (
                <Martini className="h-3.5 w-3.5 text-rust" />
              ) : (
                <Users className="h-3.5 w-3.5 text-rust" />
              )}
              Yield
            </div>
            <div className="mt-1 font-display text-lg font-semibold text-espresso">
              {formatServingsCount(recipe.servings, multiplier)}{' '}
              <span className="font-sans text-sm font-normal text-espresso-soft">
                {scaledYieldUnit}
              </span>
            </div>
          </div>

          {showOvenTemp && (
            <div
              className={cn(
                'rounded-2xl border px-3.5 py-3 transition',
                highAltitude && recipe.altitudeTempF
                  ? 'border-alpine/40 bg-alpine-soft'
                  : 'border-border-warm bg-cream/70',
              )}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                <Flame className="h-3.5 w-3.5 text-rust" />
                Oven Temp
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-display text-lg font-semibold text-espresso">
                <span>{activeOvenTemp ? `${activeOvenTemp}°F` : '—'}</span>
                {highAltitude && recipe.altitudeTempF && (
                  <span
                    title="Altitude adjustment"
                    aria-label="Altitude adjustment"
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-alpine text-paper"
                  >
                    <Mountain className="h-3 w-3" />
                  </span>
                )}
              </div>
            </div>
          )}

          <div
            className={cn(
              'rounded-2xl border px-3.5 py-3 transition',
              !isDrink && highAltitude && recipe.altitudeCookTimeNote
                ? 'border-alpine/40 bg-alpine-soft'
                : 'border-border-warm bg-cream/70',
            )}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
              <Clock className="h-3.5 w-3.5 text-rust" />
              Time
            </div>
            <div className="mt-1 text-sm font-semibold text-espresso">
              {!isDrink && highAltitude && recipe.altitudeCookTimeNote ? (
                <span>{recipe.altitudeCookTimeNote}</span>
              ) : totalTime ? (
                <div>
                  <span className="font-display text-lg">{totalTime}</span>
                  {recipe.prepTimeMin && recipe.cookTimeMin ? (
                    <div className="text-[11px] font-normal text-espresso-muted">
                      {[
                        `Prep ${formatMinutes(recipe.prepTimeMin)}`,
                        `${isDrink ? 'Infuse' : 'Cook'} ${formatMinutes(recipe.cookTimeMin)}`,
                      ].join(' · ')}
                    </div>
                  ) : null}
                </div>
              ) : (
                <span className="font-display text-lg">—</span>
              )}
            </div>
          </div>

          <div
            className={cn(
              'rounded-2xl border border-border-warm bg-cream/70 px-3.5 py-3',
              !showOvenTemp && 'col-span-2 sm:col-span-1',
            )}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
              {isDrink ? (
                <Martini className="h-3.5 w-3.5 shrink-0 text-rust" />
              ) : (
                <UtensilsCrossed className="h-3.5 w-3.5 shrink-0 text-rust" />
              )}
              {isDrink ? 'Glassware & Tools' : 'Pan / Dish'}
            </div>
            <div className="mt-1 break-words text-sm font-semibold leading-snug text-espresso">
              {recipe.panSize || '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Kitchen Controls Toolbar */}
      <div className="border-b border-border-warm bg-cream/55 px-4 py-4 sm:px-8">
        <div className="flex flex-col gap-4">
          {/* Row 1: Batch Scaling + Target Servings */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Batch
              </span>
              {scalePresets.map((preset) => {
                const active = Math.abs(multiplier - preset) < 0.01
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyMultiplier(preset)}
                    className={cn(
                      'min-h-[36px] min-w-[44px] rounded-xl px-2.5 py-1.5 text-sm font-semibold transition',
                      active
                        ? 'bg-espresso text-paper shadow-xs'
                        : 'border border-border-warm bg-paper text-espresso-soft hover:border-espresso/40 hover:text-espresso',
                    )}
                  >
                    {preset}×
                  </button>
                )
              })}

              {/* Custom multiplier input */}
              <div className="ml-1 flex items-center rounded-xl border border-border-warm bg-paper px-2 py-1">
                <input
                  type="number"
                  step="0.25"
                  min="0.1"
                  max="50"
                  aria-label="Custom batch multiplier"
                  value={customMultText}
                  onChange={(e) => {
                    setCustomMultText(e.target.value)
                    const val = Number(e.target.value)
                    if (Number.isFinite(val) && val >= 0.1 && val <= 50) {
                      setMultiplier(val)
                      setTargetServingsText(String(Math.max(1, Math.round(recipe.servings * val))))
                    }
                  }}
                  className="no-spinner w-12 bg-transparent text-center text-sm font-semibold text-espresso focus:outline-none"
                />
                <span className="text-xs font-semibold text-espresso-muted">×</span>
              </div>
            </div>

            {/* Target Servings Stepper (whole servings) */}
            <div className="flex max-w-full items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-2.5 py-1.5">
              <span className="mr-0.5 shrink-0 text-xs font-medium text-espresso-muted">Target:</span>
              <button
                type="button"
                disabled={wholeServings <= 1}
                onClick={() => handleTargetServingsChange(wholeServings - 1)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cream text-espresso transition hover:bg-cream-deep disabled:opacity-35"
                aria-label="Decrease target servings"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label="Target servings"
                value={targetServingsText}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/[^0-9]/g, '')
                  setTargetServingsText(digitsOnly)
                  if (digitsOnly) {
                    const parsed = Number.parseInt(digitsOnly, 10)
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      const whole = Math.min(maxWholeServings, parsed)
                      const nextMult = computeMultiplierFromServings(recipe.servings, whole)
                      setMultiplier(nextMult)
                      setCustomMultText(String(Number(nextMult.toFixed(2))))
                    }
                  }
                }}
                onBlur={() => setTargetServingsText(String(wholeServings))}
                className="w-10 shrink-0 bg-transparent text-center text-sm font-semibold text-espresso focus:outline-none"
              />
              <button
                type="button"
                disabled={wholeServings >= maxWholeServings}
                onClick={() => handleTargetServingsChange(wholeServings + 1)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cream text-espresso transition hover:bg-cream-deep disabled:opacity-35"
                aria-label="Increase target servings"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <span className="ml-0.5 min-w-0 truncate text-xs text-espresso-muted">{scaledYieldUnit}</span>
            </div>
          </div>

          {/* Row 2: Measurement Toggle + High Altitude Toggle + Copy Recipe */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex max-w-full flex-wrap items-center gap-2.5">
              {/* Measurement segmented pill (drink-aware vs food) */}
              <div
                className="inline-flex max-w-full flex-wrap items-center rounded-2xl border border-border-warm bg-paper p-0.5 sm:rounded-full"
                role="group"
                aria-label="Measurement units"
              >
                {isDrink ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('volume')}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        measureMode === 'volume'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      fl oz
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('ml')}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        measureMode === 'ml'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      mL
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('spoons')}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        measureMode === 'spoons'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      tbsp / tsp
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('grams')}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                        measureMode === 'grams'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      <Scale className="h-3 w-3" />
                      g
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('volume')}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        measureMode === 'volume'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      Volume
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('grams')}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        measureMode === 'grams'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      <Scale className="h-3 w-3" />
                      Weight (g)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasureMode('ounces')}
                      className={cn(
                        'rounded-full px-2.5 py-1.5 text-xs font-semibold transition',
                        measureMode === 'ounces'
                          ? 'bg-espresso text-paper'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      oz
                    </button>
                  </>
                )}
              </div>

              {/* High Altitude Pill Toggle */}
              {hasAltitudeData && (
                <div
                  className="inline-flex max-w-full flex-wrap items-center rounded-2xl border border-border-warm bg-paper p-0.5 sm:rounded-full"
                  role="group"
                  aria-label="Altitude mode"
                >
                  <button
                    type="button"
                    onClick={() => setHighAltitude(false)}
                    className={cn(
                      'rounded-full px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:px-3',
                      !highAltitude
                        ? 'bg-espresso text-paper'
                        : 'text-espresso-soft hover:text-espresso',
                    )}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setHighAltitude(true)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:px-3',
                      highAltitude
                        ? 'bg-alpine text-paper shadow-xs'
                        : 'text-alpine hover:bg-alpine-soft',
                    )}
                  >
                    <Mountain className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      High Altitude
                      <span className="hidden sm:inline">
                        {' '}
                        ({altitudeFt.toLocaleString()} ft)
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Copy Recipe Button */}
            <button
              type="button"
              onClick={handleCopyRecipe}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-border-warm bg-paper px-3.5 py-1.5 text-xs font-semibold text-espresso transition hover:border-rust/50 hover:bg-butter-soft"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-sage" />
                  <span className="text-sage">Copied to Clipboard</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-rust" />
                  Copy Recipe{Math.abs(multiplier - 1) > 0.01 ? ` (${formatMultiplier(multiplier)})` : ''}
                </>
              )}
            </button>
          </div>

          {/* Scaling Notes Banner */}
          {recipe.scalingNotes && (
            <div
              className={cn(
                'flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed transition',
                Math.abs(multiplier - 1) > 0.01
                  ? 'border-butter bg-butter-soft text-espresso'
                  : 'border-border-warm/70 bg-paper/70 text-espresso-soft',
              )}
            >
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rust" />
              <span>
                <strong className="font-semibold">Batch tip:</strong> {recipe.scalingNotes}
              </span>
            </div>
          )}

          {/* High Altitude General Notes Callout */}
          {!isDrink && highAltitude && recipe.altitudeNotes && (
            <div className="flex items-start gap-2.5 rounded-xl border border-alpine/30 bg-alpine-soft px-4 py-3 text-sm leading-relaxed text-espresso">
              <Mountain className="mt-0.5 h-4 w-4 shrink-0 text-alpine" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-alpine">
                  High Altitude Notes ({altitudeFt.toLocaleString()} ft)
                </div>
                <p className="mt-0.5 text-espresso-soft">{recipe.altitudeNotes}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Content: Ingredients + Instructions */}
      <div className="grid gap-8 px-4 py-6 sm:px-8 sm:py-7 lg:grid-cols-12">
        {/* Ingredients Column */}
        <section className="min-w-0 lg:col-span-5" aria-labelledby="ingredients-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="ingredients-heading" className="font-display text-2xl font-semibold text-espresso">
                Ingredients
              </h2>
              {hasEstimatedWeights && (
                <p className="mt-0.5 text-[11px] text-espresso-muted">
                  <span className="font-semibold">~</span> estimated from built-in pantry density table
                </p>
              )}
            </div>

            {recipe.ingredients.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-cream-deep px-2.5 py-0.5 text-xs font-semibold text-espresso-soft">
                  {checkedIngredients.size}/{recipe.ingredients.length}
                </span>
                {checkedIngredients.size > 0 && (
                  <button
                    type="button"
                    onClick={resetIngredientChecks}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rust hover:bg-rust-soft"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>

          <ul className="space-y-1.5">
            {formattedIngredients.map(({ ing, fmt }, idx) => {
              const prevSection = idx > 0 ? formattedIngredients[idx - 1].ing.sectionHeader : null
              const showSection = ing.sectionHeader && ing.sectionHeader !== prevSection
              const isChecked = checkedIngredients.has(ing.id)

              return (
                <React.Fragment key={ing.id}>
                  {showSection && (
                    <li className="pb-1 pt-3 first:pt-0">
                      <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-rust">
                        {ing.sectionHeader}
                      </h3>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => toggleIngredient(ing.id)}
                      className={cn(
                        'group flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition',
                        isChecked ? 'bg-sage-soft/55' : 'hover:bg-cream/80',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                          isChecked
                            ? 'border-sage bg-sage text-paper'
                            : 'border-espresso-muted/50 bg-paper group-hover:border-rust',
                        )}
                      >
                        {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </span>

                      <span className="min-w-0 flex-1 text-[15px] leading-snug">
                        <span className={cn(isChecked && 'text-espresso-muted line-through')}>
                          {fmt.amountText && (
                            <strong
                              className={cn(
                                'mr-1.5 font-semibold',
                                fmt.isWeightMode ? 'text-rust-dark' : 'text-espresso',
                              )}
                            >
                              {fmt.amountText}
                            </strong>
                          )}
                          <span className="text-espresso">{fmt.nameText}</span>
                          {fmt.noteText && (
                            <span className="text-espresso-muted">, {fmt.noteText}</span>
                          )}
                        </span>

                        {ing.badge && (
                          <span className="ml-2 inline-block rounded-full bg-butter-soft px-2 py-0.5 align-middle text-[11px] font-medium text-espresso-soft">
                            {ing.badge}
                          </span>
                        )}

                        {!isDrink && highAltitude && ing.altitudeNote && (
                          <span className="mt-1 flex items-center gap-1 rounded-lg bg-alpine-soft px-2 py-1 text-xs font-medium text-alpine">
                            <Mountain className="h-3 w-3 shrink-0" />
                            {ing.altitudeNote}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                </React.Fragment>
              )
            })}
          </ul>
        </section>

        {/* Instructions Column */}
        <section className="min-w-0 lg:col-span-7" aria-labelledby="steps-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="steps-heading" className="font-display text-2xl font-semibold text-espresso">
              Instructions
            </h2>

            {recipe.steps.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-cream-deep px-2.5 py-0.5 text-xs font-semibold text-espresso-soft">
                  {checkedSteps.size}/{recipe.steps.length} done
                </span>
                {checkedSteps.size > 0 && (
                  <button
                    type="button"
                    onClick={resetStepChecks}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rust hover:bg-rust-soft"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>

          <ol className="space-y-3">
            {recipe.steps.map((step, idx) => {
              const prevSection = idx > 0 ? recipe.steps[idx - 1].sectionHeader : null
              const showSection = step.sectionHeader && step.sectionHeader !== prevSection
              const isDone = checkedSteps.has(step.id)

              return (
                <React.Fragment key={step.id}>
                  {showSection && (
                    <li className="pt-3 first:pt-0">
                      <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-rust">
                        {step.sectionHeader}
                      </h3>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      className={cn(
                        'group flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition',
                        isDone
                          ? 'border-sage/25 bg-sage-soft/50 opacity-75'
                          : 'border-border-warm/80 bg-cream/35 hover:border-butter hover:bg-butter-soft/25',
                      )}
                    >
                      <span className="relative flex h-7 w-7 shrink-0 items-center justify-center">
                        {isDone ? (
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg border-2 border-sage bg-sage text-paper">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <>
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 flex items-center justify-center rounded-full bg-espresso font-display text-sm font-semibold text-paper transition-[opacity,transform] duration-150 ease-out group-hover:scale-75 group-hover:opacity-0 group-focus-visible:scale-75 group-focus-visible:opacity-0"
                            >
                              {idx + 1}
                            </span>
                            <span
                              aria-hidden="true"
                              className="absolute inset-0.5 scale-75 rounded-lg border-2 border-rust bg-paper opacity-0 transition-[opacity,transform] duration-150 ease-out group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100"
                            />
                            <span className="sr-only">Step {idx + 1}</span>
                          </>
                        )}
                      </span>
                      <p
                        className={cn(
                          'min-w-0 flex-1 break-words pt-0.5 text-[15px] leading-relaxed text-espresso',
                          isDone && 'line-through text-espresso-muted',
                        )}
                      >
                        {step.body}
                      </p>
                    </button>
                  </li>
                </React.Fragment>
              )
            })}
          </ol>

          {/* Notes & Variations */}
          {noteParagraphs.length > 0 && (
            <div className="mt-7 rounded-2xl border border-border-warm bg-cream/55 p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0 text-rust" />
                <h3 className="font-display text-lg font-semibold text-espresso">
                  Notes &amp; Variations
                </h3>
              </div>
              <div className="space-y-3 text-sm leading-relaxed text-espresso-soft">
                {noteParagraphs.map((para, i) => (
                  <p key={i} className="whitespace-pre-line break-words">
                    {para}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Gallery Strip */}
          {recipe.photos.length > 1 && (
            <div className="mt-8 border-t border-border-warm pt-6">
              <h3 className="mb-3 font-display text-lg font-semibold text-espresso">
                Photo Gallery
              </h3>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {recipe.photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="group relative aspect-square overflow-hidden rounded-xl border border-border-warm bg-cream-deep"
                  >
                    <img
                      src={photoSrc(photo, true)}
                      alt={photo.caption || `Photo ${idx + 1}`}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <Lightbox
        photos={lightboxPhotos}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
        onPromoteToHero={isPublicShare ? undefined : onPromoteToHero}
      />
    </article>
  )
}
