import React, { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Camera,
  GripVertical,
  Loader2,
  Martini,
  Minus,
  Mountain,
  Plus,
  Scale,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import type { Photo, Recipe, RecipeInput, RecipeType, Tag } from '@/lib/types'
import { parseIngredientLine } from '@/lib/ingredient-parser'
import { cn } from '@/lib/utils'
import { useAppContext } from './AppContext'
import {
  deletePhotoFn,
  estimateWeightsAiFn,
  promotePhotoToHeroFn,
  suggestAltitudeAiFn,
} from '@/server/fns'

export interface IngredientDraftRow {
  localId: string
  sectionHeader: string
  quantity: string
  quantityMax: string
  unit: string
  weightGrams: string
  weightIsEstimated: boolean
  name: string
  note: string
  badge: string
  altitudeNote: string
}

export interface StepDraftRow {
  localId: string
  sectionHeader: string
  body: string
}

export interface RecipeEditorInitialData {
  recipeType?: RecipeType
  title?: string
  description?: string | null
  notes?: string | null
  servings?: number
  servingsUnit?: string
  prepTimeMin?: number | null
  cookTimeMin?: number | null
  ovenTempF?: number | null
  panSize?: string | null
  scalingNotes?: string | null
  altitudeEnabled?: boolean
  altitudeTempF?: number | null
  altitudeCookTimeNote?: string | null
  altitudeNotes?: string | null
  heroPhotoId?: string | null
  sourceUrl?: string | null
  tags?: string[]
  ingredients?: Array<{
    sectionHeader?: string | null
    quantity?: number | null
    quantityMax?: number | null
    unit?: string | null
    weightGrams?: number | null
    weightIsEstimated?: boolean
    name: string
    note?: string | null
    badge?: string | null
    altitudeNote?: string | null
  }>
  steps?: Array<{
    sectionHeader?: string | null
    body: string
  }>
}

interface RecipeEditorProps {
  mode: 'create' | 'edit'
  existingRecipe?: Recipe
  initialData?: RecipeEditorInitialData
  existingTags: Tag[]
  altitudeFt: number
  onSubmit: (
    input: RecipeInput,
    pendingNewPhotos: Array<{ file: File; setAsHero: boolean }>,
  ) => Promise<void>
  onPhotosChanged?: () => Promise<void> | void
  onCancel?: () => void
}

function makeLocalId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function emptyIngredient(): IngredientDraftRow {
  return {
    localId: makeLocalId(),
    sectionHeader: '',
    quantity: '',
    quantityMax: '',
    unit: '',
    weightGrams: '',
    weightIsEstimated: false,
    name: '',
    note: '',
    badge: '',
    altitudeNote: '',
  }
}

function emptyStep(): StepDraftRow {
  return {
    localId: makeLocalId(),
    sectionHeader: '',
    body: '',
  }
}

export function RecipeEditor({
  mode,
  existingRecipe,
  initialData,
  existingTags,
  altitudeFt,
  onSubmit,
  onPhotosChanged,
  onCancel,
}: RecipeEditorProps) {
  const { authorName, authManaged, ensureAuthorName, openAuthorPrompt } = useAppContext()
  const seed = initialData ?? existingRecipe

  const [recipeType, setRecipeType] = useState<RecipeType>(seed?.recipeType ?? 'food')
  const isDrink = recipeType === 'drink'

  const [title, setTitle] = useState(seed?.title ?? '')
  const [description, setDescription] = useState(seed?.description ?? '')
  const [notes, setNotes] = useState(seed?.notes ?? '')
  const [servings, setServings] = useState(
    String(seed?.servings ?? (seed?.recipeType === 'drink' ? 1 : 4)),
  )
  const [servingsUnit, setServingsUnit] = useState(
    seed?.servingsUnit ?? (seed?.recipeType === 'drink' ? 'cocktail' : 'servings'),
  )
  const [prepTimeMin, setPrepTimeMin] = useState(
    seed?.prepTimeMin != null ? String(seed.prepTimeMin) : '',
  )
  const [cookTimeMin, setCookTimeMin] = useState(
    seed?.cookTimeMin != null ? String(seed.cookTimeMin) : '',
  )
  const [ovenTempF, setOvenTempF] = useState(
    seed?.ovenTempF != null ? String(seed.ovenTempF) : '',
  )
  const [panSize, setPanSize] = useState(seed?.panSize ?? '')
  const [scalingNotes, setScalingNotes] = useState(seed?.scalingNotes ?? '')
  const [sourceUrl, setSourceUrl] = useState(seed?.sourceUrl ?? '')

  // High altitude
  const [altitudeEnabled, setAltitudeEnabled] = useState(Boolean(seed?.altitudeEnabled))
  const [altitudeTempF, setAltitudeTempF] = useState(
    seed?.altitudeTempF != null ? String(seed.altitudeTempF) : '',
  )
  const [altitudeCookTimeNote, setAltitudeCookTimeNote] = useState(
    seed?.altitudeCookTimeNote ?? '',
  )
  const [altitudeNotes, setAltitudeNotes] = useState(seed?.altitudeNotes ?? '')

  // Ingredients
  const [ingredients, setIngredients] = useState<IngredientDraftRow[]>(() => {
    const src = seed?.ingredients ?? []
    if (src.length === 0) return [emptyIngredient()]
    return src.map((ing) => ({
      localId: makeLocalId(),
      sectionHeader: ing.sectionHeader ?? '',
      quantity: ing.quantity != null ? String(ing.quantity) : '',
      quantityMax: ing.quantityMax != null ? String(ing.quantityMax) : '',
      unit: ing.unit ?? '',
      weightGrams: ing.weightGrams != null ? String(ing.weightGrams) : '',
      weightIsEstimated: Boolean(ing.weightIsEstimated),
      name: ing.name ?? '',
      note: ing.note ?? '',
      badge: ing.badge ?? '',
      altitudeNote: ing.altitudeNote ?? '',
    }))
  })
  const [quickAddText, setQuickAddText] = useState('')
  const [dragIngIdx, setDragIngIdx] = useState<number | null>(null)

  // Steps
  const [steps, setSteps] = useState<StepDraftRow[]>(() => {
    const src = seed?.steps ?? []
    if (src.length === 0) return [emptyStep()]
    return src.map((s) => ({
      localId: makeLocalId(),
      sectionHeader: s.sectionHeader ?? '',
      body: s.body ?? '',
    }))
  })
  const [dragStepIdx, setDragStepIdx] = useState<number | null>(null)

  // Tags
  const [selectedTags, setSelectedTags] = useState<string[]>(() => {
    if (initialData?.tags) return initialData.tags
    if (existingRecipe?.tags) return existingRecipe.tags.map((t) => t.name)
    return []
  })
  const [tagInput, setTagInput] = useState('')

  // Photos
  const [photos, setPhotos] = useState<Photo[]>(existingRecipe?.photos ?? [])
  const [heroPhotoId, setHeroPhotoId] = useState<string | null>(
    existingRecipe?.heroPhotoId ?? null,
  )
  const [pendingPhotos, setPendingPhotos] = useState<
    Array<{ file: File; previewUrl: string; setAsHero: boolean }>
  >([])
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)

  // AI & Save states
  const [estimatingWeights, setEstimatingWeights] = useState(false)
  const [suggestingAltitude, setSuggestingAltitude] = useState(false)
  const [aiBanner, setAiBanner] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleRecipeTypeChange = (next: RecipeType) => {
    setRecipeType(next)
    if (next === 'drink') {
      if (servings === '4' && servingsUnit === 'servings') {
        setServings('1')
        setServingsUnit('cocktail')
      }
      setOvenTempF('')
      setAltitudeEnabled(false)
    } else {
      if (servings === '1' && servingsUnit === 'cocktail') {
        setServings('4')
        setServingsUnit('servings')
      }
    }
  }

  const handleQuickAddIngredients = () => {
    const lines = quickAddText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0) return

    const parsed: IngredientDraftRow[] = lines.map((line) => {
      const p = parseIngredientLine(line, { recipeType })
      return {
        localId: makeLocalId(),
        sectionHeader: '',
        quantity: p.quantity != null ? String(Number(p.quantity.toFixed(3))) : '',
        quantityMax: p.quantityMax != null ? String(Number(p.quantityMax.toFixed(3))) : '',
        unit: p.unit ?? '',
        weightGrams: p.weightGrams != null ? String(p.weightGrams) : '',
        weightIsEstimated: p.weightIsEstimated,
        name: p.name,
        note: p.note ?? '',
        badge: '',
        altitudeNote: '',
      }
    })

    setIngredients((prev) => {
      const nonEmpty = prev.filter((r) => r.name.trim() !== '')
      return [...nonEmpty, ...parsed]
    })
    setQuickAddText('')
  }

  const moveItem = <T,>(arr: T[], from: number, to: number): T[] => {
    if (to < 0 || to >= arr.length) return arr
    const copy = [...arr]
    const [moved] = copy.splice(from, 1)
    copy.splice(to, 0, moved)
    return copy
  }

  const addTag = (raw: string) => {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
    if (!clean) return
    if (!selectedTags.includes(clean)) {
      setSelectedTags((prev) => [...prev, clean])
    }
    setTagInput('')
  }

  const tagSuggestions = existingTags
    .map((t) => t.name)
    .filter(
      (name) =>
        !selectedTags.includes(name) &&
        (!tagInput.trim() || name.includes(tagInput.trim().toLowerCase())),
    )
    .slice(0, 10)

  const handleEstimateWeightsAi = async () => {
    const validRows = ingredients.filter((i) => i.name.trim())
    if (validRows.length === 0) return
    setEstimatingWeights(true)
    setError(null)
    setAiBanner(null)
    try {
      const estimates = await estimateWeightsAiFn({
        data: {
          ingredients: ingredients.map((i) => ({
            quantity: i.quantity ? Number(i.quantity) : null,
            unit: i.unit.trim() || null,
            name: i.name.trim(),
            note: i.note.trim() || null,
          })),
        },
      })
      const estMap = new Map(estimates.map((e) => [e.index, e.weightGrams]))
      let filled = 0
      setIngredients((prev) =>
        prev.map((row, idx) => {
          const g = estMap.get(idx)
          if (g != null && g > 0) {
            filled += 1
            return { ...row, weightGrams: String(Math.round(g)), weightIsEstimated: true }
          }
          return row
        }),
      )
      setAiBanner(`AI estimated gram weights for ${filled} ingredient(s).`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to estimate weights')
    } finally {
      setEstimatingWeights(false)
    }
  }

  const handleSuggestAltitudeAi = async () => {
    setSuggestingAltitude(true)
    setError(null)
    setAiBanner(null)
    try {
      const suggestion = await suggestAltitudeAiFn({
        data: {
          title: title.trim() || 'Untitled Recipe',
          ovenTempF: ovenTempF ? Number(ovenTempF) : null,
          cookTimeMin: cookTimeMin ? Number(cookTimeMin) : null,
          panSize: panSize.trim() || null,
          ingredients: ingredients.map((i) => ({
            quantity: i.quantity ? Number(i.quantity) : null,
            unit: i.unit.trim() || null,
            name: i.name.trim(),
            note: i.note.trim() || null,
          })),
          steps: steps.map((s) => s.body.trim()).filter(Boolean),
        },
      })

      setAltitudeEnabled(true)
      if (suggestion.altitudeTempF != null) {
        setAltitudeTempF(String(suggestion.altitudeTempF))
      }
      if (suggestion.altitudeCookTimeNote) {
        setAltitudeCookTimeNote(suggestion.altitudeCookTimeNote)
      }
      if (suggestion.altitudeNotes) {
        setAltitudeNotes(suggestion.altitudeNotes)
      }

      const adjMap = new Map(
        suggestion.ingredientAdjustments.map((a) => [a.index, a.altitudeNote]),
      )
      setIngredients((prev) =>
        prev.map((row, idx) => {
          const note = adjMap.get(idx)
          return note ? { ...row, altitudeNote: note } : row
        }),
      )
      setAiBanner(`Populated high-altitude adjustments for ${altitudeFt.toLocaleString()} ft.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to suggest altitude adjustments')
    } finally {
      setSuggestingAltitude(false)
    }
  }

  const handleSelectPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const list = Array.from(files)

    if (mode === 'edit' && existingRecipe) {
      const name = (await ensureAuthorName('Sign your name to upload photos')) || 'Family Member'
      setUploadingPhoto(true)
      setError(null)
      try {
        for (let i = 0; i < list.length; i++) {
          const fd = new FormData()
          fd.append('file', list[i])
          fd.append('recipeId', existingRecipe.id)
          fd.append('uploadedBy', name)
          const shouldBeHero = !heroPhotoId && photos.length === 0 && i === 0
          fd.append('setAsHero', String(shouldBeHero))

          const res = await fetch('/api/uploads', { method: 'POST', body: fd })
          if (!res.ok) {
            const d = await res.json().catch(() => ({}))
            throw new Error(d.error || 'Upload failed')
          }
          const { photo } = (await res.json()) as { photo: Photo }
          setPhotos((prev) => [...prev, photo])
          if (shouldBeHero) setHeroPhotoId(photo.id)
        }
        await onPhotosChanged?.()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Photo upload failed')
      } finally {
        setUploadingPhoto(false)
        if (photoInputRef.current) photoInputRef.current.value = ''
      }
    } else {
      setPendingPhotos((prev) => [
        ...prev,
        ...list.map((file, idx) => ({
          file,
          previewUrl: URL.createObjectURL(file),
          setAsHero: prev.length === 0 && idx === 0,
        })),
      ])
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  const handleDeleteExistingPhoto = async (photoId: string) => {
    await deletePhotoFn({ data: { photoId } })
    setPhotos((prev) => prev.filter((p) => p.id !== photoId))
    if (heroPhotoId === photoId) setHeroPhotoId(null)
    await onPhotosChanged?.()
  }

  const handleSetExistingHero = async (photoId: string) => {
    if (!existingRecipe) return
    await promotePhotoToHeroFn({ data: { recipeId: existingRecipe.id, photoId } })
    setHeroPhotoId(photoId)
    await onPhotosChanged?.()
  }

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Please enter a recipe title.')
      return
    }

    const name = await ensureAuthorName(
      mode === 'create'
        ? 'Sign your name so everyone knows who added this recipe'
        : 'Sign your name so your edit is recorded in revision history',
    )
    if (!name) return

    const cleanedIngredients = ingredients
      .filter((row) => row.name.trim() !== '')
      .map((row, idx) => ({
        sortOrder: idx,
        sectionHeader: row.sectionHeader.trim() || null,
        quantity: row.quantity.trim() ? Number(row.quantity) : null,
        quantityMax: row.quantityMax.trim() ? Number(row.quantityMax) : null,
        unit: row.unit.trim() || null,
        weightGrams: row.weightGrams.trim() ? Number(row.weightGrams) : null,
        weightIsEstimated: row.weightIsEstimated,
        name: row.name.trim(),
        note: row.note.trim() || null,
        badge: row.badge.trim() || null,
        altitudeNote: row.altitudeNote.trim() || null,
      }))

    const cleanedSteps = steps
      .filter((row) => row.body.trim() !== '')
      .map((row, idx) => ({
        sortOrder: idx,
        sectionHeader: row.sectionHeader.trim() || null,
        body: row.body.trim(),
      }))

    const payload: RecipeInput = {
      recipeType,
      title: title.trim(),
      description: description.trim() || null,
      notes: notes.trim() || null,
      servings: Math.max(1, Math.round(Number(servings)) || (isDrink ? 1 : 4)),
      servingsUnit: servingsUnit.trim() || (isDrink ? 'cocktail' : 'servings'),
      prepTimeMin: prepTimeMin.trim() ? Math.round(Number(prepTimeMin)) : null,
      cookTimeMin: cookTimeMin.trim() ? Math.round(Number(cookTimeMin)) : null,
      ovenTempF: !isDrink && ovenTempF.trim() ? Math.round(Number(ovenTempF)) : null,
      panSize: panSize.trim() || null,
      scalingNotes: scalingNotes.trim() || null,
      altitudeEnabled: isDrink ? false : altitudeEnabled,
      altitudeTempF: !isDrink && altitudeTempF.trim() ? Math.round(Number(altitudeTempF)) : null,
      altitudeCookTimeNote: !isDrink ? altitudeCookTimeNote.trim() || null : null,
      altitudeNotes: !isDrink ? altitudeNotes.trim() || null : null,
      heroPhotoId,
      sourceUrl: sourceUrl.trim() || null,
      authorName: name,
      ingredients: cleanedIngredients,
      steps: cleanedSteps,
      tags: selectedTags,
    }

    setSaving(true)
    setError(null)
    try {
      await onSubmit(
        payload,
        pendingPhotos.map((p) => ({ file: p.file, setAsHero: p.setAsHero })),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save recipe')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmitForm} className="space-y-6">
      {error && (
        <div className="rounded-2xl border border-rust/30 bg-rust-soft px-4 py-3 text-sm font-medium text-rust">
          {error}
        </div>
      )}

      {aiBanner && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-sage/30 bg-sage-soft px-4 py-3 text-sm text-sage">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            {aiBanner}
          </span>
          <button type="button" onClick={() => setAiBanner(null)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Basics Card */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-espresso">
            Recipe Basics
          </h2>

          {/* Food vs Drink Bifurcation */}
          <div
            className="inline-flex items-center gap-1 rounded-full border border-border-warm bg-cream/70 p-1"
            role="group"
            aria-label="Recipe category"
          >
            <button
              type="button"
              onClick={() => handleRecipeTypeChange('food')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                !isDrink
                  ? 'bg-espresso text-paper shadow-xs'
                  : 'text-espresso-soft hover:text-espresso',
              )}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Food
            </button>
            <button
              type="button"
              onClick={() => handleRecipeTypeChange('drink')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                isDrink
                  ? 'bg-rust text-paper shadow-xs'
                  : 'text-espresso-soft hover:text-espresso',
              )}
            >
              <Martini className="h-3.5 w-3.5" />
              Drink
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isDrink ? 'e.g. Pomegranate Whiskey Sour' : 'e.g. Classic Sweet Corn Casserole'
              }
              className="w-full rounded-xl border border-border-warm bg-cream/50 px-4 py-3 font-display text-xl text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              Short Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isDrink
                  ? 'A quick 1–2 sentence tasting note or vibe for this drink...'
                  : 'A warm 1–2 sentence intro or family memory about this dish...'
              }
              className="w-full rounded-xl border border-border-warm bg-cream/50 px-3.5 py-2.5 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Base Yield *
              </label>
              <div className="flex items-center justify-between rounded-xl border border-border-warm bg-cream/50 px-1.5 py-1 focus-within:border-rust focus-within:bg-paper">
                <button
                  type="button"
                  disabled={(Number.parseInt(servings, 10) || 1) <= 1}
                  onClick={() =>
                    setServings(String(Math.max(1, (Number.parseInt(servings, 10) || 1) - 1)))
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-paper text-espresso shadow-2xs transition hover:bg-cream-deep disabled:opacity-35"
                  aria-label="Decrease base yield"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label="Base yield"
                  value={servings}
                  onChange={(e) => setServings(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => {
                    const parsed = Number.parseInt(servings, 10)
                    setServings(
                      String(Number.isFinite(parsed) && parsed >= 1 ? Math.min(1000, parsed) : isDrink ? 1 : 4),
                    )
                  }}
                  className="w-14 bg-transparent text-center text-sm font-semibold text-espresso focus:outline-none"
                />
                <button
                  type="button"
                  disabled={(Number.parseInt(servings, 10) || 1) >= 1000}
                  onClick={() =>
                    setServings(String(Math.min(1000, (Number.parseInt(servings, 10) || 0) + 1)))
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-paper text-espresso shadow-2xs transition hover:bg-cream-deep disabled:opacity-35"
                  aria-label="Increase base yield"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Yield Unit
              </label>
              <input
                type="text"
                value={servingsUnit}
                onChange={(e) => setServingsUnit(e.target.value)}
                placeholder={isDrink ? 'cocktail, drink, pitcher…' : 'servings, cookies…'}
                className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
            </div>
          </div>

          <div className={cn('grid gap-2.5', isDrink ? 'grid-cols-2' : 'grid-cols-3')}>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Prep (min)
              </label>
              <input
                type="number"
                min="0"
                value={prepTimeMin}
                onChange={(e) => setPrepTimeMin(e.target.value)}
                placeholder={isDrink ? '5' : '15'}
                className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                {isDrink ? 'Infuse / Steep (min)' : 'Cook (min)'}
              </label>
              <input
                type="number"
                min="0"
                value={cookTimeMin}
                onChange={(e) => setCookTimeMin(e.target.value)}
                placeholder={isDrink ? '—' : '45'}
                className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
            </div>
            {!isDrink && (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                  Oven (°F)
                </label>
                <input
                  type="number"
                  min="100"
                  max="1000"
                  value={ovenTempF}
                  onChange={(e) => setOvenTempF(e.target.value)}
                  placeholder="350"
                  className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              {isDrink ? 'Glassware & Tools' : 'Pan / Cookware Size'}
            </label>
            <input
              type="text"
              value={panSize}
              onChange={(e) => setPanSize(e.target.value)}
              placeholder={
                isDrink
                  ? 'e.g. Rocks glass (large cube) · cocktail shaker'
                  : 'e.g. 8×8" baking dish or 12" skillet'
              }
              className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              Source URL (optional)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              {isDrink
                ? 'Batching & Pitcher Tip (optional)'
                : 'Scaled Batch Pan & Timing Hint (optional)'}
            </label>
            <input
              type="text"
              value={scalingNotes}
              onChange={(e) => setScalingNotes(e.target.value)}
              placeholder={
                isDrink
                  ? 'e.g. Pre-batch in a pitcher without ice; shake individual rounds to order'
                  : 'e.g. 2× batch fits a 9×13" pan, bake ~55–65 min'
              }
              className="w-full rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Tags & Photos */}
      <section className="recipe-paper grid gap-6 rounded-3xl p-5 sm:p-7 md:grid-cols-2">
        {/* Tags */}
        <div>
          <h2 className="mb-3 font-display text-xl font-semibold text-espresso">Tags</h2>
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {selectedTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-full bg-butter-soft px-3 py-1 text-xs font-semibold text-espresso"
              >
                #{tag}
                <button
                  type="button"
                  onClick={() => setSelectedTags((prev) => prev.filter((t) => t !== tag))}
                  className="rounded-full p-0.5 hover:bg-espresso/10"
                  aria-label={`Remove tag ${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault()
                  addTag(tagInput)
                }
              }}
              placeholder="Add tag (e.g. weeknight, baking)…"
              className="flex-1 rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addTag(tagInput)}
              className="rounded-xl border border-border-warm bg-cream px-3 py-2 text-xs font-semibold text-espresso hover:bg-cream-deep"
            >
              Add
            </button>
          </div>
          {tagSuggestions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {tagSuggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => addTag(sug)}
                  className="rounded-full border border-border-warm bg-paper px-2.5 py-0.5 text-[11px] text-espresso-muted hover:border-rust/40 hover:text-espresso"
                >
                  + {sug}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Photos */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-espresso">Photos</h2>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => handleSelectPhotos(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => photoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-cream px-3 py-1.5 text-xs font-semibold text-espresso hover:bg-cream-deep"
            >
              {uploadingPhoto ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5 text-rust" />
              )}
              Upload Photo(s)
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {photos.map((photo) => {
              const isHero = photo.id === heroPhotoId
              return (
                <div
                  key={photo.id}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-border-warm bg-cream-deep"
                >
                  <img
                    src={`/api/uploads/${photo.thumbPath}`}
                    alt={photo.caption || 'Recipe photo'}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleSetExistingHero(photo.id)}
                    className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isHero
                        ? 'bg-butter text-espresso'
                        : 'bg-espresso/75 text-cream opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <Star className={`inline h-2.5 w-2.5 ${isHero ? 'fill-current' : ''}`} /> Hero
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteExistingPhoto(photo.id)}
                    className="absolute right-1.5 top-1.5 rounded-full bg-espresso/75 p-1 text-cream opacity-0 group-hover:opacity-100 hover:bg-rust"
                    aria-label="Delete photo"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )
            })}

            {pendingPhotos.map((p, idx) => (
              <div
                key={p.previewUrl}
                className="relative aspect-square overflow-hidden rounded-xl border border-border-warm bg-cream-deep"
              >
                <img src={p.previewUrl} alt="Pending upload" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() =>
                    setPendingPhotos((prev) =>
                      prev.map((item, i) => ({ ...item, setAsHero: i === idx })),
                    )
                  }
                  className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    p.setAsHero ? 'bg-butter text-espresso' : 'bg-espresso/70 text-cream'
                  }`}
                >
                  Hero
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(p.previewUrl)
                    setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))
                  }}
                  className="absolute right-1.5 top-1.5 rounded-full bg-espresso/75 p-1 text-cream"
                  aria-label="Remove pending photo"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          {photos.length === 0 && pendingPhotos.length === 0 && (
            <p className="rounded-xl border border-dashed border-border-warm bg-cream/35 p-4 text-center text-xs text-espresso-muted">
              Auto-resized to lightweight WebP on upload. First photo becomes the Hero image.
            </p>
          )}
        </div>
      </section>

      {/* Structured Ingredients Card */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-espresso">
              Ingredients
            </h2>
            <p className="text-xs text-espresso-muted">
              Structured rows enable accurate arbitrary scaling &amp; weight/volume switching.
            </p>
          </div>
          <button
            type="button"
            disabled={estimatingWeights}
            onClick={handleEstimateWeightsAi}
            className="inline-flex items-center gap-1.5 rounded-full border border-border-warm bg-butter-soft px-3.5 py-1.5 text-xs font-semibold text-espresso transition hover:bg-butter/60 disabled:opacity-50"
          >
            {estimatingWeights ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Scale className="h-3.5 w-3.5 text-rust" />
            )}
            Estimate Weights (AI)
          </button>
        </div>

        {/* Quick-Add Parser */}
        <div className="mb-5 rounded-2xl border border-border-warm bg-cream/60 p-3.5">
          <label className="mb-1.5 block text-xs font-semibold text-espresso-soft">
            Quick-add ingredients (one per line, auto-parsed into fields)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={2}
              value={quickAddText}
              onChange={(e) => setQuickAddText(e.target.value)}
              placeholder={
                isDrink
                  ? '2 oz bourbon whiskey\n1 oz fresh pomegranate juice\n0.75 oz fresh lemon juice'
                  : '4 tbsp unsalted butter, melted\n1 1/2 cups all-purpose flour\n1 (15 oz) can creamed corn'
              }
              className="flex-1 rounded-xl border border-border-warm bg-paper px-3 py-2 text-sm text-espresso placeholder:text-espresso-muted/65 focus:border-rust focus:outline-none"
            />
            <button
              type="button"
              onClick={handleQuickAddIngredients}
              disabled={!quickAddText.trim()}
              className="self-end rounded-xl bg-espresso px-4 py-2 text-xs font-semibold text-paper transition hover:bg-rust disabled:opacity-40 sm:self-stretch"
            >
              Parse &amp; Add
            </button>
          </div>
        </div>

        {/* Ingredient Rows */}
        <div className="space-y-3">
          {ingredients.map((row, idx) => (
            <div
              key={row.localId}
              draggable
              onDragStart={() => setDragIngIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIngIdx !== null && dragIngIdx !== idx) {
                  setIngredients((prev) => moveItem(prev, dragIngIdx, idx))
                }
                setDragIngIdx(null)
              }}
              className="rounded-2xl border border-border-warm bg-cream/35 p-3"
            >
              <div className="flex items-start gap-2">
                <div className="flex flex-col items-center gap-0.5 pt-1 text-espresso-muted">
                  <GripVertical className="h-4 w-4 cursor-grab" />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => setIngredients((prev) => moveItem(prev, idx, idx - 1))}
                    className="rounded p-0.5 hover:bg-cream-deep disabled:opacity-25"
                    aria-label="Move ingredient up"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === ingredients.length - 1}
                    onClick={() => setIngredients((prev) => moveItem(prev, idx, idx + 1))}
                    className="rounded p-0.5 hover:bg-cream-deep disabled:opacity-25"
                    aria-label="Move ingredient down"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>

                <div className="grid flex-1 gap-2 sm:grid-cols-12">
                  <input
                    type="number"
                    step="any"
                    placeholder="Qty"
                    value={row.quantity}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                      )
                    }
                    className="rounded-lg border border-border-warm bg-paper px-2.5 py-1.5 text-sm sm:col-span-2"
                  />
                  <input
                    type="text"
                    placeholder={isDrink ? 'Unit (fl oz, dash)' : 'Unit (cup, tbsp)'}
                    value={row.unit}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)),
                      )
                    }
                    className="rounded-lg border border-border-warm bg-paper px-2.5 py-1.5 text-sm sm:col-span-2"
                  />
                  <input
                    type="text"
                    placeholder="Ingredient name *"
                    value={row.name}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)),
                      )
                    }
                    className="rounded-lg border border-border-warm bg-paper px-2.5 py-1.5 text-sm font-medium sm:col-span-4"
                  />
                  <input
                    type="text"
                    placeholder="Prep note (melted, diced)"
                    value={row.note}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, note: e.target.value } : r)),
                      )
                    }
                    className="rounded-lg border border-border-warm bg-paper px-2.5 py-1.5 text-sm sm:col-span-2"
                  />
                  <div className="relative sm:col-span-2">
                    <input
                      type="number"
                      step="any"
                      placeholder="Weight"
                      value={row.weightGrams}
                      onChange={(e) =>
                        setIngredients((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, weightGrams: e.target.value, weightIsEstimated: false }
                              : r,
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-border-warm bg-paper py-1.5 pl-2.5 pr-6 text-sm"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-espresso-muted">
                      g
                    </span>
                  </div>

                  {/* Secondary optional fields row */}
                  <input
                    type="text"
                    placeholder={
                      isDrink ? 'Section (e.g. Optional & Garnish)' : 'Section header (optional)'
                    }
                    value={row.sectionHeader}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, sectionHeader: e.target.value } : r,
                        ),
                      )
                    }
                    className={cn(
                      'rounded-lg border border-border-warm/70 bg-paper/70 px-2.5 py-1 text-xs',
                      isDrink ? 'sm:col-span-6' : 'sm:col-span-4',
                    )}
                  />
                  <input
                    type="text"
                    placeholder={
                      isDrink ? 'Badge (e.g. Optional)' : 'Badge (e.g. Vegetarian variant)'
                    }
                    value={row.badge}
                    onChange={(e) =>
                      setIngredients((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, badge: e.target.value } : r)),
                      )
                    }
                    className={cn(
                      'rounded-lg border border-border-warm/70 bg-paper/70 px-2.5 py-1 text-xs',
                      isDrink ? 'sm:col-span-6' : 'sm:col-span-4',
                    )}
                  />
                  {!isDrink && (
                    <input
                      type="text"
                      placeholder="High-altitude adjustment (optional)"
                      value={row.altitudeNote}
                      onChange={(e) =>
                        setIngredients((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, altitudeNote: e.target.value } : r,
                          ),
                        )
                      }
                      className="rounded-lg border border-alpine/30 bg-alpine-soft/40 px-2.5 py-1 text-xs sm:col-span-4"
                    />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setIngredients((prev) =>
                      prev.length > 1 ? prev.filter((_, i) => i !== idx) : [emptyIngredient()],
                    )
                  }
                  className="rounded-lg p-1.5 text-espresso-muted hover:bg-rust-soft hover:text-rust"
                  aria-label="Remove ingredient"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setIngredients((prev) => [...prev, emptyIngredient()])}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border-warm bg-cream/40 px-4 py-2 text-xs font-semibold text-espresso-soft hover:border-rust hover:text-espresso"
        >
          <Plus className="h-4 w-4" />
          Add Ingredient Row
        </button>
      </section>

      {/* Structured Steps Card */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <h2 className="mb-4 font-display text-xl font-semibold text-espresso">
          Instructions
        </h2>

        <div className="space-y-3">
          {steps.map((step, idx) => (
            <div
              key={step.localId}
              draggable
              onDragStart={() => setDragStepIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragStepIdx !== null && dragStepIdx !== idx) {
                  setSteps((prev) => moveItem(prev, dragStepIdx, idx))
                }
                setDragStepIdx(null)
              }}
              className="flex items-start gap-2.5 rounded-2xl border border-border-warm bg-cream/35 p-3"
            >
              <div className="flex flex-col items-center gap-1 pt-1 text-espresso-muted">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-espresso font-display text-xs font-semibold text-paper">
                  {idx + 1}
                </span>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => setSteps((prev) => moveItem(prev, idx, idx - 1))}
                  className="rounded p-0.5 hover:bg-cream-deep disabled:opacity-25"
                  aria-label="Move step up"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === steps.length - 1}
                  onClick={() => setSteps((prev) => moveItem(prev, idx, idx + 1))}
                  className="rounded p-0.5 hover:bg-cream-deep disabled:opacity-25"
                  aria-label="Move step down"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
              </div>

              <div className="flex-1 space-y-2">
                <input
                  type="text"
                  placeholder="Optional section header (e.g. For the Sauce)"
                  value={step.sectionHeader}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, sectionHeader: e.target.value } : s,
                      ),
                    )
                  }
                  className="w-full rounded-lg border border-border-warm/70 bg-paper/75 px-2.5 py-1 text-xs"
                />
                <textarea
                  rows={2}
                  placeholder={`Step ${idx + 1} instructions…`}
                  value={step.body}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s)),
                    )
                  }
                  className="w-full rounded-xl border border-border-warm bg-paper px-3 py-2 text-sm text-espresso focus:border-rust focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  setSteps((prev) =>
                    prev.length > 1 ? prev.filter((_, i) => i !== idx) : [emptyStep()],
                  )
                }
                className="rounded-lg p-1.5 text-espresso-muted hover:bg-rust-soft hover:text-rust"
                aria-label="Remove step"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setSteps((prev) => [...prev, emptyStep()])}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border-warm bg-cream/40 px-4 py-2 text-xs font-semibold text-espresso-soft hover:border-rust hover:text-espresso"
        >
          <Plus className="h-4 w-4" />
          Add Step
        </button>
      </section>

      {/* Notes & Variations Card */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-rust" />
          <div>
            <h2 className="font-display text-xl font-semibold text-espresso">
              Notes &amp; Variations
            </h2>
            <p className="text-xs text-espresso-muted">
              {isDrink
                ? 'Optional spirit swaps, riffs, garnish twists, or tasting tips (separate from checkable steps). Separate paragraphs with a blank line.'
                : 'Optional variations, substitutions, storage tips, or make-ahead notes (separate from checkable steps). Separate paragraphs with a blank line.'}
            </p>
          </div>
        </div>
        <textarea
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={
            isDrink
              ? 'e.g. Rye swap: bump maple syrup to ½ fl oz.\n\nNew York Sour twist: float pomegranate juice on top…'
              : 'e.g. Make-ahead tip: assemble the night before and bring to room temp 30 min before baking…'
          }
          className="w-full rounded-xl border border-border-warm bg-cream/50 px-3.5 py-2.5 text-sm leading-relaxed text-espresso focus:border-rust focus:bg-paper focus:outline-none"
        />
      </section>

      {/* High Altitude Adjustments Card (food recipes only) */}
      {!isDrink && (
      <section className="recipe-paper rounded-3xl border-alpine/25 p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-alpine-soft text-alpine">
              <Mountain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-espresso">
                High-Altitude Adjustments ({altitudeFt.toLocaleString()} ft)
              </h2>
              <p className="text-xs text-espresso-muted">
                Optional overrides shown when someone flips the High Altitude pill on this recipe.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={suggestingAltitude}
            onClick={handleSuggestAltitudeAi}
            className="inline-flex items-center gap-1.5 rounded-full bg-alpine px-3.5 py-2 text-xs font-semibold text-paper transition hover:bg-alpine/90 disabled:opacity-50"
          >
            {suggestingAltitude ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Suggest High-Altitude Adjustments
          </button>
        </div>

        <label className="mb-4 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-espresso">
          <input
            type="checkbox"
            checked={altitudeEnabled}
            onChange={(e) => setAltitudeEnabled(e.target.checked)}
            className="h-4 w-4 rounded accent-alpine"
          />
          Show High-Altitude toggle on this recipe card
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              Adjusted Oven Temp (°F)
            </label>
            <input
              type="number"
              min="100"
              max="1000"
              value={altitudeTempF}
              onChange={(e) => setAltitudeTempF(e.target.value)}
              placeholder="e.g. 365"
              className="w-full rounded-xl border border-border-warm bg-alpine-soft/30 px-3 py-2 text-sm text-espresso focus:border-alpine focus:bg-paper focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              Adjusted Bake / Cook Time Note
            </label>
            <input
              type="text"
              value={altitudeCookTimeNote}
              onChange={(e) => setAltitudeCookTimeNote(e.target.value)}
              placeholder="e.g. 40–45 min (check 5–8 min early)"
              className="w-full rounded-xl border border-border-warm bg-alpine-soft/30 px-3 py-2 text-sm text-espresso focus:border-alpine focus:bg-paper focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
              High-Altitude Notes &amp; Tips
            </label>
            <textarea
              rows={3}
              value={altitudeNotes}
              onChange={(e) => setAltitudeNotes(e.target.value)}
              placeholder="Tips for leavening, liquid, egg beating, or testing doneness at elevation…"
              className="w-full rounded-xl border border-border-warm bg-alpine-soft/30 px-3.5 py-2.5 text-sm text-espresso focus:border-alpine focus:bg-paper focus:outline-none"
            />
          </div>
        </div>
      </section>
      )}

      {/* Sticky Save Footer */}
      <div className="recipe-paper sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
        <div className="text-xs text-espresso-muted">
          {authorName ? (
            <>
              Saving as <strong className="text-espresso">{authorName}</strong>
              {!authManaged && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={() => openAuthorPrompt('Update your display name')}
                    className="text-rust hover:underline"
                  >
                    (change)
                  </button>
                </>
              )}
            </>
          ) : (
            <span>You&rsquo;ll be asked for a display name when you save.</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-espresso-soft hover:bg-cream-deep"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-rust px-6 py-2.5 text-sm font-semibold text-paper shadow-xs transition hover:bg-rust-dark disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'create' ? 'Save Recipe' : 'Save Changes'}
          </button>
        </div>
      </div>
    </form>
  )
}
