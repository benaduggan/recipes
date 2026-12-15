import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Camera,
  GitFork,
  Loader2,
  Martini,
  Minus,
  Mountain,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import {
  ALLERGEN_DEFINITIONS,
  getAllergenShortLabel,
  normalizeAllergens,
  suggestAllergensFromIngredients,
} from '@/lib/allergens'
import type { AllergenKey, Photo, Recipe, RecipeInput, RecipeType, Tag } from '@/lib/types'
import { parseIngredientLine } from '@/lib/ingredient-parser'
import {
  hydrateIngredientItems,
  hydrateStepItems,
  makeEditorLocalId,
  parseQuantityInput,
  serializeIngredientItems,
  serializeStepItems,
  type IngredientListItem,
  type IngredientRowItem,
  type StepListItem,
} from '@/lib/editor-lists'
import { setUnsavedEditsDirty } from '@/lib/auth-recovery'
import { cn } from '@/lib/utils'
import { useAppContext } from './AppContext'
import { SortableIngredientList } from './SortableIngredientList'
import { SortableStepList } from './SortableStepList'
import {
  deletePhotoFn,
  estimateWeightsAiFn,
  promotePhotoToHeroFn,
  suggestAltitudeAiFn,
} from '@/server/fns'

export interface RecipeEditorInitialData {
  parentRecipeId?: string | null
  remixLabel?: string | null
  remixNote?: string | null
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
  allergens?: AllergenKey[]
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
  initialPendingPhotos?: Array<{
    file: File
    previewUrl?: string
    setAsHero?: boolean
  }>
}

interface RecipeEditorProps {
  mode: 'create' | 'edit'
  existingRecipe?: Recipe
  initialData?: RecipeEditorInitialData
  /** Treat the form as dirty immediately (e.g. an unsaved AI-imported or Sue-drafted recipe). */
  initialDirty?: boolean
  existingTags: Tag[]
  altitudeFt: number
  onSubmit: (
    input: RecipeInput,
    pendingNewPhotos: Array<{ file: File; setAsHero: boolean }>,
  ) => Promise<void>
  onPhotosChanged?: () => Promise<void> | void
  onCancel?: () => void
}

export function RecipeEditor({
  mode,
  existingRecipe,
  initialData,
  initialDirty = false,
  existingTags,
  altitudeFt,
  onSubmit,
  onPhotosChanged,
  onCancel,
}: RecipeEditorProps) {
  const { authorName, authManaged, ensureAuthorName, openAuthorPrompt } = useAppContext()
  const seed = initialData ?? existingRecipe

  const parentRecipeId = seed?.parentRecipeId ?? null
  const isRemix = Boolean(parentRecipeId)
  const [remixLabel, setRemixLabel] = useState(
    seed?.remixLabel ?? (isRemix && authorName ? `${authorName}'s Remix` : ''),
  )
  const [remixNote, setRemixNote] = useState(seed?.remixNote ?? '')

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

  // Ingredients (interleaved section headers + ingredient rows)
  const [ingredientItems, setIngredientItems] = useState<IngredientListItem[]>(() =>
    hydrateIngredientItems(seed?.ingredients ?? []),
  )
  const [quickAddText, setQuickAddText] = useState('')

  // Steps (interleaved section headers + instruction steps)
  const [stepItems, setStepItems] = useState<StepListItem[]>(() =>
    hydrateStepItems(seed?.steps ?? []),
  )

  // Tags
  const [selectedTags, setSelectedTags] = useState<string[]>(() => {
    if (initialData?.tags) return initialData.tags
    if (existingRecipe?.tags) return existingRecipe.tags.map((t) => t.name)
    return []
  })
  const [tagInput, setTagInput] = useState('')

  // Allergens
  const [selectedAllergens, setSelectedAllergens] = useState<AllergenKey[]>(() =>
    normalizeAllergens(initialData?.allergens ?? existingRecipe?.allergens ?? []),
  )

  // Photos
  const [photos, setPhotos] = useState<Photo[]>(existingRecipe?.photos ?? [])
  const [heroPhotoId, setHeroPhotoId] = useState<string | null>(
    existingRecipe?.heroPhotoId ?? null,
  )
  const [pendingPhotos, setPendingPhotos] = useState<
    Array<{ file: File; previewUrl: string; setAsHero: boolean }>
  >(() => {
    const seeded = initialData?.initialPendingPhotos ?? []
    if (seeded.length === 0) return []
    const hasExplicitHero = seeded.some((p) => p.setAsHero)
    return seeded.map((p, idx) => ({
      file: p.file,
      previewUrl: p.previewUrl || URL.createObjectURL(p.file),
      setAsHero: hasExplicitHero ? Boolean(p.setAsHero) : idx === 0,
    }))
  })
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)

  // AI & Save states
  const [estimatingWeights, setEstimatingWeights] = useState(false)
  const [suggestingAltitude, setSuggestingAltitude] = useState(false)
  const [aiBanner, setAiBanner] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const formSignature = useMemo(
    () =>
      JSON.stringify({
        remixLabel,
        remixNote,
        recipeType,
        title,
        description,
        notes,
        servings,
        servingsUnit,
        prepTimeMin,
        cookTimeMin,
        ovenTempF,
        panSize,
        scalingNotes,
        sourceUrl,
        altitudeEnabled,
        altitudeTempF,
        altitudeCookTimeNote,
        altitudeNotes,
        ingredientItems,
        quickAddText,
        stepItems,
        selectedTags,
        tagInput,
        selectedAllergens,
        pendingPhotoCount: pendingPhotos.length,
      }),
    [
      remixLabel,
      remixNote,
      recipeType,
      title,
      description,
      notes,
      servings,
      servingsUnit,
      prepTimeMin,
      cookTimeMin,
      ovenTempF,
      panSize,
      scalingNotes,
      sourceUrl,
      altitudeEnabled,
      altitudeTempF,
      altitudeCookTimeNote,
      altitudeNotes,
      ingredientItems,
      quickAddText,
      stepItems,
      selectedTags,
      tagInput,
      selectedAllergens,
      pendingPhotos.length,
    ],
  )
  const initialSignatureRef = useRef<string | null>(null)
  if (initialSignatureRef.current === null) {
    initialSignatureRef.current = formSignature
  }
  const isDirty = initialDirty || formSignature !== initialSignatureRef.current

  useEffect(() => {
    setUnsavedEditsDirty('recipe-editor', isDirty)
    return () => {
      setUnsavedEditsDirty('recipe-editor', false)
    }
  }, [isDirty])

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

    const parsed: IngredientRowItem[] = lines.map((line) => {
      const p = parseIngredientLine(line, { recipeType })
      return {
        kind: 'ingredient',
        localId: makeEditorLocalId('ing'),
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

    setIngredientItems((prev) => {
      const nonEmpty = prev.filter((item) => item.kind === 'section' || item.name.trim() !== '')
      return [...nonEmpty, ...parsed]
    })
    setQuickAddText('')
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
    const ingRows = ingredientItems.filter(
      (i): i is IngredientRowItem => i.kind === 'ingredient',
    )
    const validRows = ingRows.filter((i) => i.name.trim())
    if (validRows.length === 0) return
    setEstimatingWeights(true)
    setError(null)
    setAiBanner(null)
    try {
      const estimates = await estimateWeightsAiFn({
        data: {
          ingredients: ingRows.map((i) => ({
            quantity: parseQuantityInput(i.quantity),
            unit: i.unit.trim() || null,
            name: i.name.trim(),
            note: i.note.trim() || null,
          })),
        },
      })
      const estByLocalId = new Map<string, number>()
      for (const e of estimates) {
        const target = ingRows[e.index]
        if (target && e.weightGrams != null && e.weightGrams > 0) {
          estByLocalId.set(target.localId, e.weightGrams)
        }
      }
      let filled = 0
      setIngredientItems((prev) =>
        prev.map((item) => {
          if (item.kind !== 'ingredient') return item
          const g = estByLocalId.get(item.localId)
          if (g != null && g > 0) {
            filled += 1
            return { ...item, weightGrams: String(Math.round(g)), weightIsEstimated: true }
          }
          return item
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
    const ingRows = ingredientItems.filter(
      (i): i is IngredientRowItem => i.kind === 'ingredient',
    )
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
          ingredients: ingRows.map((i) => ({
            quantity: parseQuantityInput(i.quantity),
            unit: i.unit.trim() || null,
            name: i.name.trim(),
            note: i.note.trim() || null,
          })),
          steps: stepItems
            .filter((s) => s.kind === 'step')
            .map((s) => s.body.trim())
            .filter(Boolean),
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

      const adjByLocalId = new Map<string, string>()
      for (const a of suggestion.ingredientAdjustments) {
        const target = ingRows[a.index]
        if (target && a.altitudeNote) {
          adjByLocalId.set(target.localId, a.altitudeNote)
        }
      }
      setIngredientItems((prev) =>
        prev.map((item) => {
          if (item.kind !== 'ingredient') return item
          const note = adjByLocalId.get(item.localId)
          return note ? { ...item, altitudeNote: note } : item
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

  const detectedAllergens = useMemo(
    () => suggestAllergensFromIngredients(serializeIngredientItems(ingredientItems)),
    [ingredientItems],
  )
  const suggestedKeySet = useMemo(
    () => new Set(detectedAllergens.map((d) => d.allergen)),
    [detectedAllergens],
  )
  const uncheckedSuggestions = useMemo(
    () => detectedAllergens.filter((d) => !selectedAllergens.includes(d.allergen)),
    [detectedAllergens, selectedAllergens],
  )

  const toggleAllergen = (key: AllergenKey) => {
    setSelectedAllergens((prev) =>
      normalizeAllergens(
        prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
      ),
    )
  }

  const applySuggestedAllergens = () => {
    setSelectedAllergens((prev) =>
      normalizeAllergens([...prev, ...detectedAllergens.map((d) => d.allergen)]),
    )
  }

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isRemix && !remixLabel.trim()) {
      setError('Please enter a short Remix Tab Name (e.g. "Brown Butter" or "Ben\'s Version").')
      return
    }
    if (isRemix && !remixNote.trim()) {
      setError('Please add a short explanation of why you remixed this recipe or what changed.')
      return
    }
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

    const cleanedIngredients = serializeIngredientItems(ingredientItems)
    const cleanedSteps = serializeStepItems(stepItems)

    const payload: RecipeInput = {
      parentRecipeId,
      remixLabel: isRemix ? remixLabel.trim() : null,
      remixNote: isRemix ? remixNote.trim() : null,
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
      allergens: selectedAllergens,
      allergensReviewed: true,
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

      {/* Remix Metadata Card (shown when creating or editing a remix) */}
      {isRemix && (
        <section className="recipe-paper rounded-3xl border-plum/25 bg-plum-soft/50 p-5 sm:p-7">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-plum text-paper">
              <GitFork className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-espresso">
                Remix Details
              </h2>
              <p className="text-xs text-espresso-muted">
                This remix stays linked as a tab on the original recipe—change any ingredients,
                brands, or steps freely below.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Remix Tab Name *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={remixLabel}
                onChange={(e) => setRemixLabel(e.target.value)}
                placeholder="e.g. Ben's Brown Butter, Caramelized Onion, Spicy Rye"
                className="w-full rounded-xl border border-border-warm bg-paper px-3.5 py-2.5 text-sm font-semibold text-espresso focus:border-plum focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Why this remix? / What&rsquo;s your twist? *
              </label>
              <textarea
                rows={2}
                required
                maxLength={1000}
                value={remixNote}
                onChange={(e) => setRemixNote(e.target.value)}
                placeholder="e.g. Browning the butter first and caramelizing the onions adds a deeper, nutty richness without extra sugar."
                className="w-full rounded-xl border border-border-warm bg-paper px-3.5 py-2.5 text-sm leading-relaxed text-espresso focus:border-plum focus:outline-none"
              />
            </div>
          </div>
        </section>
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
            <div className="flex flex-col justify-between">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Base Yield *
              </label>
              <div className="flex items-center justify-between gap-1 rounded-xl border border-border-warm bg-cream/50 px-1.5 py-1 focus-within:border-rust focus-within:bg-paper">
                <button
                  type="button"
                  disabled={(Number.parseInt(servings, 10) || 1) <= 1}
                  onClick={() =>
                    setServings(String(Math.max(1, (Number.parseInt(servings, 10) || 1) - 1)))
                  }
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-paper text-espresso shadow-2xs transition hover:bg-cream-deep disabled:opacity-35"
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
                  className="w-full min-w-0 flex-1 bg-transparent text-center text-sm font-semibold text-espresso focus:outline-none"
                />
                <button
                  type="button"
                  disabled={(Number.parseInt(servings, 10) || 1) >= 1000}
                  onClick={() =>
                    setServings(String(Math.min(1000, (Number.parseInt(servings, 10) || 0) + 1)))
                  }
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-paper text-espresso shadow-2xs transition hover:bg-cream-deep disabled:opacity-35"
                  aria-label="Increase base yield"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex flex-col justify-between">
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
            <div className="flex flex-col justify-between">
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
            <div className="flex flex-col justify-between">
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
              <div className="flex flex-col justify-between">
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

      {/* Allergens Card */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rust" />
            <div>
              <h2 className="font-display text-xl font-semibold text-espresso">
                Allergens &amp; Dietary Flags
              </h2>
              <p className="text-xs text-espresso-muted">
                Check everything this recipe contains so family members can filter safely.
              </p>
            </div>
          </div>
          {selectedAllergens.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedAllergens([])}
              className="text-xs font-medium text-espresso-muted hover:text-rust"
            >
              Clear ({selectedAllergens.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {ALLERGEN_DEFINITIONS.map((def) => {
            const checked = selectedAllergens.includes(def.key)
            const suggested = !checked && suggestedKeySet.has(def.key)
            return (
              <label
                key={def.key}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition select-none',
                  checked
                    ? 'border-rust bg-rust-soft text-rust'
                    : suggested
                      ? 'border-dashed border-rust/55 bg-butter-soft/75 text-espresso hover:border-rust'
                      : 'border-border-warm bg-cream/55 text-espresso-soft hover:border-rust/40 hover:text-espresso',
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleAllergen(def.key)}
                  className="h-3.5 w-3.5 rounded accent-rust"
                />
                <span>{def.label}</span>
              </label>
            )
          })}
        </div>

        {uncheckedSuggestions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-butter/60 bg-butter-soft/65 px-3.5 py-2.5 text-xs text-espresso">
            <span>
              <strong>Detected from ingredients:</strong>{' '}
              {uncheckedSuggestions
                .map(
                  (d) =>
                    `${getAllergenShortLabel(d.allergen)} (${d.matchedIngredients.slice(0, 2).join(', ')})`,
                )
                .join(' · ')}
            </span>
            <button
              type="button"
              onClick={applySuggestedAllergens}
              className="shrink-0 rounded-xl bg-espresso px-3 py-1 text-[11px] font-semibold text-paper transition hover:bg-rust"
            >
              Check suggested
            </button>
          </div>
        )}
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
              className="min-w-0 flex-1 rounded-xl border border-border-warm bg-cream/50 px-3 py-2 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addTag(tagInput)}
              className="shrink-0 rounded-xl border border-border-warm bg-cream px-3 py-2 text-xs font-semibold text-espresso hover:bg-cream-deep"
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
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
                    className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                      isHero
                        ? 'bg-butter text-espresso'
                        : 'bg-espresso/75 text-cream opacity-100 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100'
                    }`}
                  >
                    <Star className={`inline h-2.5 w-2.5 ${isHero ? 'fill-current' : ''}`} /> Hero
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteExistingPhoto(photo.id)}
                    className="absolute right-1.5 top-1.5 rounded-full bg-espresso/75 p-1 text-cream opacity-100 transition hover:bg-rust focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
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
                    if (p.previewUrl.startsWith('blob:')) {
                      URL.revokeObjectURL(p.previewUrl)
                    }
                    setPendingPhotos((prev) => {
                      const next = prev.filter((_, i) => i !== idx)
                      if (
                        p.setAsHero &&
                        next.length > 0 &&
                        !heroPhotoId &&
                        !next.some((item) => item.setAsHero)
                      ) {
                        next[0] = { ...next[0], setAsHero: true }
                      }
                      return next
                    })
                  }}
                  className="absolute right-1.5 top-1.5 rounded-full bg-espresso/75 p-1 text-cream transition hover:bg-rust"
                  aria-label="Remove photo"
                  title="Remove photo"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          {pendingPhotos.length > 0 && (
            <p className="mt-2 text-[11px] text-espresso-muted">
              Click <strong>Hero</strong> to pick the cover photo, or <strong>&times;</strong> to
              remove any image you don&rsquo;t want saved.
            </p>
          )}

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

        {/* Card-like WYSIWYG Sortable Ingredient List */}
        <SortableIngredientList
          items={ingredientItems}
          isDrink={isDrink}
          onChange={setIngredientItems}
        />
      </section>

      {/* Structured Steps Card */}
      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        <div className="mb-4">
          <h2 className="font-display text-xl font-semibold text-espresso">
            Instructions
          </h2>
          <p className="text-xs text-espresso-muted">
            Click any step to edit inline, or drag the handle to reorder.
          </p>
        </div>

        <SortableStepList
          items={stepItems}
          isDrink={isDrink}
          onChange={setStepItems}
        />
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
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-alpine-soft text-alpine">
              <Mountain className="h-5 w-5" />
            </div>
            <div className="min-w-0">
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
      <div className="recipe-paper sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5">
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

        <div className="ml-auto flex items-center gap-2">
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
            {mode === 'create'
              ? isRemix
                ? 'Save Remix'
                : 'Save Recipe'
              : 'Save Changes'}
          </button>
        </div>
      </div>
    </form>
  )
}
