import { describe, expect, it } from 'vitest'
import {
  ALLERGEN_KEYS,
  lookupAllergenSwaps,
  normalizeAllergens,
  suggestAllergensFromIngredients,
} from '@/lib/allergens'
import { computeRecipeEditDiff, mergeRecipeEditProposal } from '@/lib/remix-diff'
import type { Recipe } from '@/lib/types'

function makeBaseRecipe(overrides?: Partial<Recipe>): Recipe {
  return {
    id: 'test-recipe-1',
    shareToken: 'share-token-1234567890',
    parentRecipeId: null,
    remixLabel: null,
    remixNote: null,
    recipeType: 'food',
    title: 'Test Cornbread',
    description: 'Warm skillet cornbread',
    notes: 'Serve warm with honey.',
    servings: 8,
    servingsUnit: 'servings',
    prepTimeMin: 10,
    cookTimeMin: 25,
    ovenTempF: 400,
    panSize: '9-inch cast iron skillet',
    scalingNotes: null,
    altitudeEnabled: false,
    altitudeTempF: null,
    altitudeCookTimeNote: null,
    altitudeNotes: null,
    heroPhotoId: 'hero-1',
    sourceUrl: 'https://example.com/cornbread',
    allergens: ['dairy', 'eggs', 'wheat', 'gluten'],
    allergensReviewed: true,
    createdBy: 'Ben',
    updatedBy: 'Ben',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ingredients: [
      {
        id: 'i1',
        recipeId: 'test-recipe-1',
        sortOrder: 0,
        sectionHeader: null,
        quantity: 1,
        quantityMax: null,
        unit: 'cup',
        weightGrams: 120,
        weightIsEstimated: false,
        name: 'all-purpose flour',
        note: null,
        badge: null,
        altitudeNote: null,
      },
      {
        id: 'i2',
        recipeId: 'test-recipe-1',
        sortOrder: 1,
        sectionHeader: null,
        quantity: 1,
        quantityMax: null,
        unit: null,
        weightGrams: null,
        weightIsEstimated: false,
        name: 'egg',
        note: 'beaten',
        badge: null,
        altitudeNote: null,
      },
    ],
    steps: [
      {
        id: 's1',
        recipeId: 'test-recipe-1',
        sortOrder: 0,
        sectionHeader: null,
        body: 'Mix dry ingredients and wet ingredients.',
      },
    ],
    tags: [{ id: 't1', name: 'baking' }],
    photos: [],
    comments: [],
    ...overrides,
  }
}

describe('allergens normalization, ingredient detection, swap guide, and edit diffs', () => {
  it('normalizes aliases, JSON strings, duplicates, and preserves canonical order', () => {
    expect(ALLERGEN_KEYS).toContain('tree-nuts')
    expect(ALLERGEN_KEYS).toContain('chicken')

    expect(
      normalizeAllergens(['Milk', 'peanut', 'TREE NUTS', 'eggs', 'egg', 'poultry', 'unknown']),
    ).toEqual(['peanuts', 'tree-nuts', 'dairy', 'eggs', 'chicken'])

    expect(normalizeAllergens('["gluten","dairy","wheat"]')).toEqual(['dairy', 'wheat', 'gluten'])
    expect(normalizeAllergens('invalid')).toEqual([])
  })

  it('detects common and hidden allergens while avoiding false positives', () => {
    const detected = suggestAllergensFromIngredients([
      { name: 'peanut butter' },
      { name: 'almond flour' },
      { name: 'creamed corn' },
      { name: 'eggplant' },
      { name: 'soy sauce' },
      { name: 'Worcestershire sauce' },
      { name: 'chicken broth' },
      { name: 'tahini' },
      { name: 'shrimp' },
    ])

    const byKey = new Map(detected.map((d) => [d.allergen, d.matchedIngredients]))

    expect(byKey.get('peanuts')).toEqual(['peanut butter'])
    expect(byKey.get('tree-nuts')).toEqual(['almond flour'])
    expect(byKey.has('dairy')).toBe(false)
    expect(byKey.has('eggs')).toBe(false)
    expect(byKey.get('wheat')).toEqual(['soy sauce'])
    expect(byKey.get('gluten')).toEqual(['soy sauce'])
    expect(byKey.get('soy')).toEqual(['soy sauce'])
    expect(byKey.get('fish')).toEqual(['Worcestershire sauce'])
    expect(byKey.get('chicken')).toEqual(['chicken broth'])
    expect(byKey.get('sesame')).toEqual(['tahini'])
    expect(byKey.get('shellfish')).toEqual(['shrimp'])
  })

  it('returns swap guides and detected allergens from lookupAllergenSwaps', () => {
    const res = lookupAllergenSwaps({
      allergens: ['dairy', 'eggs'],
      ingredients: [{ name: 'butter' }, { name: 'egg' }],
      context: 'baking',
    })
    expect(res.guides.map((g) => g.allergen)).toEqual(['dairy', 'eggs'])
    expect(res.detectedFromIngredients.map((d) => d.allergen)).toEqual(['dairy', 'eggs'])
    expect(res.safetyReminder).toContain('cross-contamination')
  })

  it('merges partial AiRecipeEditProposal patches without dropping untouched fields and computes diffs', () => {
    const current = makeBaseRecipe()
    const merged = mergeRecipeEditProposal(
      current,
      {
        changeSummary: 'Swap out eggs for flax egg and update allergens',
        allergens: ['dairy', 'wheat', 'gluten'],
        ovenTempF: 375,
        ingredients: [
          {
            sectionHeader: null,
            quantity: 1,
            quantityMax: null,
            unit: 'cup',
            weightGrams: 120,
            name: 'all-purpose flour',
            note: null,
            badge: null,
            altitudeNote: null,
          },
          {
            sectionHeader: null,
            quantity: 1,
            quantityMax: null,
            unit: 'tbsp',
            weightGrams: null,
            name: 'ground flaxseed',
            note: 'mixed with 3 tbsp water',
            badge: null,
            altitudeNote: null,
          },
        ],
      },
      'Ellie',
    )

    // Untouched fields preserved
    expect(merged.title).toBe('Test Cornbread')
    expect(merged.heroPhotoId).toBe('hero-1')
    expect(merged.sourceUrl).toBe('https://example.com/cornbread')
    expect(merged.steps).toHaveLength(1)
    expect(merged.tags).toEqual(['baking'])
    expect(merged.notes).toBe('Serve warm with honey.')
    expect(merged.authorName).toBe('Ellie')
    expect(merged.allergens).toEqual(['dairy', 'wheat', 'gluten'])
    expect(merged.allergensReviewed).toBe(true)

    const diff = computeRecipeEditDiff(current, merged)
    expect(diff.chips).toContain('Allergens')
    expect(diff.chips).toContain('Oven 400°F → 375°F')
    expect(diff.details.some((d) => d.kind === 'removed' && d.text.includes('Allergen: Eggs'))).toBe(
      true,
    )
    expect(diff.details.some((d) => d.kind === 'added' && d.text.includes('ground flaxseed'))).toBe(
      true,
    )
    expect(diff.details.some((d) => d.kind === 'removed' && d.text.includes('egg'))).toBe(true)
  })
})
