import { describe, expect, it } from 'vitest'
import { computeRemixDiff } from '@/lib/remix-diff'
import { SAMPLE_CORN_CASSEROLE } from '@/server/db/seed'

function makeBase() {
  return {
    servings: SAMPLE_CORN_CASSEROLE.servings,
    servingsUnit: SAMPLE_CORN_CASSEROLE.servingsUnit,
    prepTimeMin: SAMPLE_CORN_CASSEROLE.prepTimeMin ?? null,
    cookTimeMin: SAMPLE_CORN_CASSEROLE.cookTimeMin ?? null,
    ovenTempF: SAMPLE_CORN_CASSEROLE.ovenTempF ?? null,
    panSize: SAMPLE_CORN_CASSEROLE.panSize ?? null,
    notes: SAMPLE_CORN_CASSEROLE.notes ?? null,
    ingredients: SAMPLE_CORN_CASSEROLE.ingredients.map((i, idx) => ({
      ...i,
      id: `ing-${idx}`,
      recipeId: 'r-1',
      sectionHeader: i.sectionHeader ?? null,
      quantity: i.quantity ?? null,
      quantityMax: i.quantityMax ?? null,
      unit: i.unit ?? null,
      weightGrams: i.weightGrams ?? null,
      weightIsEstimated: Boolean(i.weightIsEstimated),
      note: i.note ?? null,
      badge: i.badge ?? null,
      altitudeNote: i.altitudeNote ?? null,
    })),
    steps: SAMPLE_CORN_CASSEROLE.steps.map((s, idx) => ({
      ...s,
      id: `step-${idx}`,
      recipeId: 'r-1',
      sectionHeader: s.sectionHeader ?? null,
    })),
  }
}

describe('computeRemixDiff', () => {
  it('detects added/tweaked ingredients, edited steps, and oven/time changes', () => {
    const original = makeBase()
    const remix = makeBase()

    // Tweak butter note -> browned
    remix.ingredients[0] = { ...remix.ingredients[0], note: 'browned' }
    // Add caramelized onions
    remix.ingredients.push({
      id: 'ing-new',
      recipeId: 'r-2',
      sortOrder: 6,
      sectionHeader: null,
      quantity: 1,
      quantityMax: null,
      unit: 'cup',
      weightGrams: null,
      weightIsEstimated: false,
      name: 'caramelized onions',
      note: 'folded in',
      badge: null,
      altitudeNote: null,
    })
    remix.ovenTempF = 390
    remix.prepTimeMin = 25
    remix.steps[1] = {
      ...remix.steps[1],
      body: 'Brown the butter first, then fold in caramelized onions and remaining ingredients.',
    }

    const diff = computeRemixDiff(original, remix)
    expect(diff.chips).toContain('+1 ingredient')
    expect(diff.chips).toContain('1 ingredient tweaked')
    expect(diff.chips).toContain('1 step updated')
    expect(diff.chips).toContain('Oven 375°F → 390°F')
    expect(diff.chips).toContain('+15 min')
    expect(diff.details.some((d) => d.text.includes('caramelized onions'))).toBe(true)
    expect(diff.details.some((d) => d.text.includes('browned'))).toBe(true)
  })

  it('detects changes to duplicate ingredient names across sections', () => {
    const original = makeBase()
    original.ingredients.push({
      id: 'ing-butter-2',
      recipeId: 'r-1',
      sortOrder: 6,
      sectionHeader: 'For the Topping',
      quantity: 2,
      quantityMax: null,
      unit: 'tbsp',
      weightGrams: 28,
      weightIsEstimated: false,
      name: original.ingredients[0].name,
      note: 'cold',
      badge: null,
      altitudeNote: null,
    })

    const remix = {
      ...original,
      ingredients: original.ingredients.map((ing, idx) =>
        idx === original.ingredients.length - 1 ? { ...ing, quantity: 4 } : ing,
      ),
    }

    const diff = computeRemixDiff(original, remix)
    expect(diff.chips).toContain('1 ingredient tweaked')
    expect(diff.details.some((d) => d.text.includes('2 tbsp') && d.text.includes('4 tbsp'))).toBe(
      true,
    )
  })
})
