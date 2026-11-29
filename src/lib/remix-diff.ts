import type { Ingredient, Recipe } from './types'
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

function formatIngredientBrief(ing: Pick<Ingredient, 'quantity' | 'quantityMax' | 'unit' | 'name' | 'note'>): string {
  const qty = formatScaledQuantity(ing.quantity, ing.quantityMax, 1)
  const unit = ing.unit ? pluralizeUnit(ing.unit, ing.quantityMax ?? ing.quantity ?? 1) : ''
  const base = [qty, unit, ing.name].filter(Boolean).join(' ')
  return ing.note ? `${base} (${ing.note})` : base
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
  >,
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
  >,
): RemixDiffSummary {
  const chips: string[] = []
  const details: RemixDiffDetail[] = []

  // 1. Compare ingredients by normalized name (preserving multiple occurrences across sections)
  const indexIngredients = (list: Ingredient[]) => {
    const map = new Map<string, Ingredient>()
    const counts = new Map<string, number>()
    for (const ing of list) {
      const base = normalizeKey(ing.name)
      const occ = counts.get(base) ?? 0
      counts.set(base, occ + 1)
      map.set(`${base}#${occ}`, ing)
    }
    return map
  }

  const origByKey = indexIngredients(original.ingredients)
  const remixByKey = indexIngredients(remix.ingredients)

  let addedIng = 0
  let removedIng = 0
  let changedIng = 0

  for (const [key, rIng] of remixByKey) {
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
        oIng.quantity === rIng.quantity &&
        oIng.quantityMax === rIng.quantityMax &&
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
    if (!remixByKey.has(key)) {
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
  const origSteps = original.steps.map((s) => normalizeKey(s.body))
  const remixSteps = remix.steps.map((s) => normalizeKey(s.body))
  const origStepSet = new Set(origSteps)
  const remixStepSet = new Set(remixSteps)

  let editedOrAddedSteps = 0
  for (let i = 0; i < remix.steps.length; i++) {
    const norm = remixSteps[i]
    if (!origStepSet.has(norm)) {
      editedOrAddedSteps += 1
      const snippet = remix.steps[i].body.trim()
      details.push({
        category: 'step',
        kind: i >= original.steps.length ? 'added' : 'changed',
        text: `Step ${i + 1}: ${snippet.length > 110 ? `${snippet.slice(0, 107)}…` : snippet}`,
      })
    }
  }

  let removedSteps = 0
  for (const norm of origSteps) {
    if (!remixStepSet.has(norm)) removedSteps += 1
  }

  if (editedOrAddedSteps > 0) {
    chips.push(`${editedOrAddedSteps} ${editedOrAddedSteps === 1 ? 'step' : 'steps'} updated`)
  } else if (removedSteps > 0) {
    chips.push(`-${removedSteps} ${removedSteps === 1 ? 'step' : 'steps'}`)
  } else if (origSteps.length === remixSteps.length && origSteps.some((s, i) => s !== remixSteps[i])) {
    chips.push('Steps reordered')
    details.push({ category: 'step', kind: 'changed', text: 'Instruction step order changed' })
  }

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

  return {
    chips: chips.slice(0, 5),
    details,
  }
}
