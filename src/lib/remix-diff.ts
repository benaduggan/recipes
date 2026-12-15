import type {
  AiRecipeEditProposal,
  AllergenKey,
  Ingredient,
  Recipe,
  RecipeInput,
} from './types'
import { getAllergenShortLabel, normalizeAllergens } from './allergens'
import { formatScaledQuantity, pluralizeUnit } from './scaling'

export interface RemixDiffDetail {
  category: 'ingredient' | 'step' | 'meta'
  kind: 'added' | 'removed' | 'changed'
  text: string
}

export interface RemixDiffSummary {
  chips: string[]
  details: RemixDiffDetail[]
}

function normalizeKey(str: string): string {
  return str.trim().toLowerCase().replace(/\s+/g, ' ')
}

function formatIngredientBrief(
  ing: DiffableIngredient,
): string {
  const qty = formatScaledQuantity(ing.quantity ?? null, ing.quantityMax ?? null, 1)
  const unit = ing.unit ? pluralizeUnit(ing.unit, ing.quantityMax ?? ing.quantity ?? 1) : ''
  const base = [qty, unit, ing.name].filter(Boolean).join(' ')
  return ing.note ? `${base} (${ing.note})` : base
}

type DiffableIngredient = {
  quantity?: number | null
  quantityMax?: number | null
  unit?: string | null
  name: string
  note?: string | null
  badge?: string | null
}

function diffIngredientsAndSteps(
  origIngredients: DiffableIngredient[],
  nextIngredients: DiffableIngredient[],
  origStepsRaw: Array<{ body: string }>,
  nextStepsRaw: Array<{ body: string }>,
): { chips: string[]; details: RemixDiffDetail[] } {
  const chips: string[] = []
  const details: RemixDiffDetail[] = []

  // 1. Compare ingredients by normalized name (preserving multiple occurrences across sections)
  const indexIngredients = (list: DiffableIngredient[]) => {
    const map = new Map<string, DiffableIngredient>()
    const counts = new Map<string, number>()
    for (const ing of list) {
      const base = normalizeKey(ing.name)
      const occ = counts.get(base) ?? 0
      counts.set(base, occ + 1)
      map.set(`${base}#${occ}`, ing)
    }
    return map
  }

  const origByKey = indexIngredients(origIngredients)
  const nextByKey = indexIngredients(nextIngredients)

  let addedIng = 0
  let removedIng = 0
  let changedIng = 0

  for (const [key, rIng] of nextByKey) {
    const oIng = origByKey.get(key)
    if (!oIng) {
      addedIng += 1
      details.push({
        category: 'ingredient',
        kind: 'added',
        text: `Added ${formatIngredientBrief(rIng)}`,
      })
    } else {
      const same =
        (oIng.quantity ?? null) === (rIng.quantity ?? null) &&
        (oIng.quantityMax ?? null) === (rIng.quantityMax ?? null) &&
        normalizeKey(oIng.unit ?? '') === normalizeKey(rIng.unit ?? '') &&
        normalizeKey(oIng.note ?? '') === normalizeKey(rIng.note ?? '') &&
        normalizeKey(oIng.badge ?? '') === normalizeKey(rIng.badge ?? '')
      if (!same) {
        changedIng += 1
        details.push({
          category: 'ingredient',
          kind: 'changed',
          text: `${formatIngredientBrief(oIng)} → ${formatIngredientBrief(rIng)}`,
        })
      }
    }
  }

  for (const [key, oIng] of origByKey) {
    if (!nextByKey.has(key)) {
      removedIng += 1
      details.push({
        category: 'ingredient',
        kind: 'removed',
        text: `Removed ${formatIngredientBrief(oIng)}`,
      })
    }
  }

  if (addedIng > 0) chips.push(`+${addedIng} ${addedIng === 1 ? 'ingredient' : 'ingredients'}`)
  if (removedIng > 0) chips.push(`-${removedIng} ${removedIng === 1 ? 'ingredient' : 'ingredients'}`)
  if (changedIng > 0) chips.push(`${changedIng} ${changedIng === 1 ? 'ingredient' : 'ingredients'} tweaked`)

  // 2. Compare steps
  const origSteps = origStepsRaw.map((s) => normalizeKey(s.body))
  const nextSteps = nextStepsRaw.map((s) => normalizeKey(s.body))
  const origStepSet = new Set(origSteps)
  const nextStepSet = new Set(nextSteps)

  let editedOrAddedSteps = 0
  for (let i = 0; i < nextStepsRaw.length; i++) {
    const norm = nextSteps[i]
    if (!origStepSet.has(norm)) {
      editedOrAddedSteps += 1
      const snippet = nextStepsRaw[i].body.trim()
      details.push({
        category: 'step',
        kind: i >= origStepsRaw.length ? 'added' : 'changed',
        text: `Step ${i + 1}: ${snippet.length > 110 ? `${snippet.slice(0, 107)}…` : snippet}`,
      })
    }
  }

  let removedSteps = 0
  for (const norm of origSteps) {
    if (!nextStepSet.has(norm)) removedSteps += 1
  }

  if (editedOrAddedSteps > 0) {
    chips.push(`${editedOrAddedSteps} ${editedOrAddedSteps === 1 ? 'step' : 'steps'} updated`)
  } else if (removedSteps > 0) {
    chips.push(`-${removedSteps} ${removedSteps === 1 ? 'step' : 'steps'}`)
  } else if (origSteps.length === nextSteps.length && origSteps.some((s, i) => s !== nextSteps[i])) {
    chips.push('Steps reordered')
    details.push({ category: 'step', kind: 'changed', text: 'Instruction step order changed' })
  }

  return { chips, details }
}

/**
 * Computes a compact, human-friendly summary of how a remix differs from its original root recipe.
 */
export function computeRemixDiff(
  original: Pick<
    Recipe,
    | 'servings'
    | 'servingsUnit'
    | 'prepTimeMin'
    | 'cookTimeMin'
    | 'ovenTempF'
    | 'panSize'
    | 'notes'
    | 'ingredients'
    | 'steps'
  > & { allergens?: AllergenKey[] },
  remix: Pick<
    Recipe,
    | 'servings'
    | 'servingsUnit'
    | 'prepTimeMin'
    | 'cookTimeMin'
    | 'ovenTempF'
    | 'panSize'
    | 'notes'
    | 'ingredients'
    | 'steps'
  > & { allergens?: AllergenKey[] },
): RemixDiffSummary {
  const { chips, details } = diffIngredientsAndSteps(
    original.ingredients,
    remix.ingredients,
    original.steps,
    remix.steps,
  )

  // 3. Compare key metadata
  if (original.ovenTempF !== remix.ovenTempF) {
    const from = original.ovenTempF ? `${original.ovenTempF}°F` : 'none'
    const to = remix.ovenTempF ? `${remix.ovenTempF}°F` : 'none'
    chips.push(`Oven ${from} → ${to}`)
    details.push({ category: 'meta', kind: 'changed', text: `Oven temp: ${from} → ${to}` })
  }

  if (original.servings !== remix.servings || normalizeKey(original.servingsUnit) !== normalizeKey(remix.servingsUnit)) {
    const from = `${original.servings} ${original.servingsUnit}`
    const to = `${remix.servings} ${remix.servingsUnit}`
    chips.push(`Yield ${to}`)
    details.push({ category: 'meta', kind: 'changed', text: `Yield: ${from} → ${to}` })
  }

  if (normalizeKey(original.panSize ?? '') !== normalizeKey(remix.panSize ?? '') && remix.panSize) {
    chips.push(remix.panSize)
    details.push({
      category: 'meta',
      kind: 'changed',
      text: `Equipment: ${original.panSize || 'none'} → ${remix.panSize}`,
    })
  }

  const origTotal = (original.prepTimeMin ?? 0) + (original.cookTimeMin ?? 0)
  const remixTotal = (remix.prepTimeMin ?? 0) + (remix.cookTimeMin ?? 0)
  if (origTotal !== remixTotal && remixTotal > 0) {
    const diff = remixTotal - origTotal
    const sign = diff > 0 ? `+${diff}` : `${diff}`
    chips.push(`${sign} min`)
    details.push({
      category: 'meta',
      kind: 'changed',
      text: `Total time: ${origTotal} min → ${remixTotal} min`,
    })
  }

  if (normalizeKey(original.notes ?? '') !== normalizeKey(remix.notes ?? '') && remix.notes?.trim()) {
    details.push({ category: 'meta', kind: 'changed', text: 'Updated notes & variations' })
  }

  const origAllergens = new Set(normalizeAllergens(original.allergens ?? []))
  const remixAllergens = new Set(normalizeAllergens(remix.allergens ?? []))
  for (const a of remixAllergens) {
    if (!origAllergens.has(a)) {
      details.push({ category: 'meta', kind: 'added', text: `Allergen: ${getAllergenShortLabel(a)}` })
    }
  }
  for (const a of origAllergens) {
    if (!remixAllergens.has(a)) {
      chips.push(`No ${getAllergenShortLabel(a)}`)
      details.push({ category: 'meta', kind: 'removed', text: `Allergen removed: ${getAllergenShortLabel(a)}` })
    }
  }

  return {
    chips: chips.slice(0, 5),
    details,
  }
}

function positiveOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function clampIntOrNull(value: number | null | undefined, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.min(max, Math.max(min, Math.round(value)))
}

/**
 * Merges a partial AI edit proposal onto the current live recipe,
 * preserving all untouched fields, photos, and remix metadata.
 */
export function mergeRecipeEditProposal(
  current: Recipe,
  patch: AiRecipeEditProposal,
  authorName: string,
): RecipeInput {
  const isDrink = current.recipeType === 'drink'

  const ingredients =
    patch.ingredients !== undefined
      ? patch.ingredients
          .filter((i) => i.name.trim().length > 0)
          .map((ing, idx) => {
            const qty = positiveOrNull(ing.quantity)
            const rawMax = positiveOrNull(ing.quantityMax)
            const wt = positiveOrNull(ing.weightGrams)
            return {
              sortOrder: idx,
              sectionHeader: ing.sectionHeader?.trim() || null,
              quantity: qty,
              quantityMax: qty != null && rawMax != null && rawMax > qty ? rawMax : null,
              unit: ing.unit?.trim() || null,
              weightGrams: wt,
              weightIsEstimated: wt != null,
              name: ing.name.trim(),
              note: ing.note?.trim() || null,
              badge: ing.badge?.trim() || null,
              altitudeNote: isDrink ? null : ing.altitudeNote?.trim() || null,
            }
          })
      : current.ingredients.map((ing, idx) => ({
          sortOrder: idx,
          sectionHeader: ing.sectionHeader,
          quantity: ing.quantity,
          quantityMax: ing.quantityMax,
          unit: ing.unit,
          weightGrams: ing.weightGrams,
          weightIsEstimated: ing.weightIsEstimated,
          name: ing.name,
          note: ing.note,
          badge: ing.badge,
          altitudeNote: ing.altitudeNote,
        }))

  const steps =
    patch.steps !== undefined
      ? patch.steps
          .filter((s) => s.body.trim().length > 0)
          .map((s, idx) => ({
            sortOrder: idx,
            sectionHeader: s.sectionHeader?.trim() || null,
            body: s.body.trim(),
          }))
      : current.steps.map((s, idx) => ({
          sortOrder: idx,
          sectionHeader: s.sectionHeader,
          body: s.body,
        }))

  const tags =
    patch.tags !== undefined
      ? Array.from(new Set(patch.tags.map((t) => t.trim().slice(0, 60)).filter(Boolean)))
      : current.tags.map((t) => t.name)

  const allergens =
    patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : current.allergens

  return {
    parentRecipeId: current.parentRecipeId,
    remixLabel: current.remixLabel,
    remixNote: current.remixNote,
    recipeType: current.recipeType,
    title: patch.title !== undefined ? patch.title.trim().slice(0, 200) || current.title : current.title,
    description:
      patch.description !== undefined ? patch.description?.trim() || null : current.description,
    notes: patch.notes !== undefined ? patch.notes?.trim().slice(0, 4000) || null : current.notes,
    servings:
      patch.servings !== undefined
        ? Math.min(1000, Math.max(0.25, patch.servings))
        : current.servings,
    servingsUnit:
      patch.servingsUnit !== undefined
        ? patch.servingsUnit.trim().slice(0, 60) || current.servingsUnit
        : current.servingsUnit,
    prepTimeMin:
      patch.prepTimeMin !== undefined
        ? clampIntOrNull(patch.prepTimeMin, 0, 10000)
        : current.prepTimeMin,
    cookTimeMin:
      patch.cookTimeMin !== undefined
        ? clampIntOrNull(patch.cookTimeMin, 0, 10000)
        : current.cookTimeMin,
    ovenTempF: isDrink
      ? null
      : patch.ovenTempF !== undefined
        ? clampIntOrNull(patch.ovenTempF, 50, 1200)
        : current.ovenTempF,
    panSize:
      patch.panSize !== undefined ? patch.panSize?.trim().slice(0, 160) || null : current.panSize,
    scalingNotes:
      patch.scalingNotes !== undefined
        ? patch.scalingNotes?.trim().slice(0, 1000) || null
        : current.scalingNotes,
    altitudeEnabled: isDrink
      ? false
      : patch.altitudeEnabled !== undefined
        ? patch.altitudeEnabled
        : current.altitudeEnabled,
    altitudeTempF: isDrink
      ? null
      : patch.altitudeTempF !== undefined
        ? clampIntOrNull(patch.altitudeTempF, 50, 1200)
        : current.altitudeTempF,
    altitudeCookTimeNote: isDrink
      ? null
      : patch.altitudeCookTimeNote !== undefined
        ? patch.altitudeCookTimeNote?.trim().slice(0, 300) || null
        : current.altitudeCookTimeNote,
    altitudeNotes: isDrink
      ? null
      : patch.altitudeNotes !== undefined
        ? patch.altitudeNotes?.trim().slice(0, 2000) || null
        : current.altitudeNotes,
    heroPhotoId: current.heroPhotoId,
    sourceUrl: current.sourceUrl,
    authorName,
    ingredients,
    steps,
    tags,
    allergens,
    allergensReviewed: patch.allergens !== undefined ? true : current.allergensReviewed,
  }
}

/**
 * Computes a human-friendly diff between a current recipe and a merged edit payload.
 */
export function computeRecipeEditDiff(current: Recipe, merged: RecipeInput): RemixDiffSummary {
  const { chips, details } = diffIngredientsAndSteps(
    current.ingredients,
    merged.ingredients,
    current.steps,
    merged.steps,
  )

  if (current.title !== merged.title) {
    chips.push('Title')
    details.push({
      category: 'meta',
      kind: 'changed',
      text: `Title: "${current.title}" → "${merged.title}"`,
    })
  }

  if (normalizeKey(current.description ?? '') !== normalizeKey(merged.description ?? '')) {
    chips.push('Description')
    details.push({
      category: 'meta',
      kind: merged.description ? 'changed' : 'removed',
      text: merged.description
        ? `Description: ${merged.description.length > 90 ? `${merged.description.slice(0, 87)}…` : merged.description}`
        : 'Removed description',
    })
  }

  const prevAllergens = new Set(normalizeAllergens(current.allergens))
  const nextAllergens = new Set(normalizeAllergens(merged.allergens ?? []))
  let allergenChanged = false
  for (const a of nextAllergens) {
    if (!prevAllergens.has(a)) {
      allergenChanged = true
      details.push({ category: 'meta', kind: 'added', text: `Allergen: ${getAllergenShortLabel(a)}` })
    }
  }
  for (const a of prevAllergens) {
    if (!nextAllergens.has(a)) {
      allergenChanged = true
      details.push({ category: 'meta', kind: 'removed', text: `Allergen: ${getAllergenShortLabel(a)}` })
    }
  }
  if (allergenChanged) {
    chips.push('Allergens')
  }

  const prevTags = new Set(current.tags.map((t) => normalizeKey(t.name)))
  const nextTags = new Set(merged.tags.map((t) => normalizeKey(t)).filter(Boolean))
  let tagsChanged = false
  for (const t of nextTags) {
    if (!prevTags.has(t)) {
      tagsChanged = true
      details.push({ category: 'meta', kind: 'added', text: `Tag: #${t}` })
    }
  }
  for (const t of prevTags) {
    if (!nextTags.has(t)) {
      tagsChanged = true
      details.push({ category: 'meta', kind: 'removed', text: `Tag: #${t}` })
    }
  }
  if (tagsChanged) {
    chips.push('Tags')
  }

  if (current.ovenTempF !== (merged.ovenTempF ?? null)) {
    const from = current.ovenTempF ? `${current.ovenTempF}°F` : 'none'
    const to = merged.ovenTempF ? `${merged.ovenTempF}°F` : 'none'
    chips.push(`Oven ${from} → ${to}`)
    details.push({ category: 'meta', kind: 'changed', text: `Oven temp: ${from} → ${to}` })
  }

  if (
    current.servings !== merged.servings ||
    normalizeKey(current.servingsUnit) !== normalizeKey(merged.servingsUnit)
  ) {
    const from = `${current.servings} ${current.servingsUnit}`
    const to = `${merged.servings} ${merged.servingsUnit}`
    chips.push(`Yield ${to}`)
    details.push({ category: 'meta', kind: 'changed', text: `Yield: ${from} → ${to}` })
  }

  if (normalizeKey(current.panSize ?? '') !== normalizeKey(merged.panSize ?? '')) {
    chips.push('Equipment')
    details.push({
      category: 'meta',
      kind: merged.panSize ? 'changed' : 'removed',
      text: `Pan / Equipment: ${current.panSize || 'none'} → ${merged.panSize || 'none'}`,
    })
  }

  if (
    current.prepTimeMin !== (merged.prepTimeMin ?? null) ||
    current.cookTimeMin !== (merged.cookTimeMin ?? null)
  ) {
    const fromTotal = (current.prepTimeMin ?? 0) + (current.cookTimeMin ?? 0)
    const toTotal = (merged.prepTimeMin ?? 0) + (merged.cookTimeMin ?? 0)
    chips.push('Times')
    details.push({
      category: 'meta',
      kind: 'changed',
      text: `Prep/Cook: ${current.prepTimeMin ?? 0}/${current.cookTimeMin ?? 0} min → ${merged.prepTimeMin ?? 0}/${merged.cookTimeMin ?? 0} min (${fromTotal} → ${toTotal} min total)`,
    })
  }

  if (normalizeKey(current.scalingNotes ?? '') !== normalizeKey(merged.scalingNotes ?? '')) {
    details.push({ category: 'meta', kind: 'changed', text: 'Updated scaling notes' })
  }

  if (normalizeKey(current.notes ?? '') !== normalizeKey(merged.notes ?? '')) {
    chips.push('Notes')
    details.push({ category: 'meta', kind: 'changed', text: 'Updated notes & variations' })
  }

  if (
    current.altitudeEnabled !== Boolean(merged.altitudeEnabled) ||
    current.altitudeTempF !== (merged.altitudeTempF ?? null) ||
    normalizeKey(current.altitudeCookTimeNote ?? '') !== normalizeKey(merged.altitudeCookTimeNote ?? '') ||
    normalizeKey(current.altitudeNotes ?? '') !== normalizeKey(merged.altitudeNotes ?? '')
  ) {
    chips.push('Altitude')
    details.push({ category: 'meta', kind: 'changed', text: 'Updated high-altitude adjustments' })
  }

  return {
    chips: chips.slice(0, 6),
    details,
  }
}
