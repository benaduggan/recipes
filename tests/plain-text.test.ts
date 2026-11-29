import { describe, expect, it } from 'vitest'
import { formatRecipePlainText } from '@/lib/plain-text'
import { SAMPLE_CORN_CASSEROLE, SAMPLE_POMEGRANATE_WHISKEY_SOUR } from '@/server/db/seed'

describe('Copy Recipe plain text formatter', () => {
  const sampleRecipe = {
    ...SAMPLE_CORN_CASSEROLE,
    description: SAMPLE_CORN_CASSEROLE.description ?? null,
    prepTimeMin: SAMPLE_CORN_CASSEROLE.prepTimeMin ?? null,
    cookTimeMin: SAMPLE_CORN_CASSEROLE.cookTimeMin ?? null,
    ovenTempF: SAMPLE_CORN_CASSEROLE.ovenTempF ?? null,
    panSize: SAMPLE_CORN_CASSEROLE.panSize ?? null,
    scalingNotes: SAMPLE_CORN_CASSEROLE.scalingNotes ?? null,
    altitudeEnabled: Boolean(SAMPLE_CORN_CASSEROLE.altitudeEnabled),
    altitudeTempF: SAMPLE_CORN_CASSEROLE.altitudeTempF ?? null,
    altitudeCookTimeNote: SAMPLE_CORN_CASSEROLE.altitudeCookTimeNote ?? null,
    altitudeNotes: SAMPLE_CORN_CASSEROLE.altitudeNotes ?? null,
    ingredients: SAMPLE_CORN_CASSEROLE.ingredients.map((i, idx) => ({
      ...i,
      id: `i-${idx}`,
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
      id: `s-${idx}`,
      recipeId: 'r-1',
      sectionHeader: s.sectionHeader ?? null,
    })),
  }

  it('reflects scaling, grams, and high-altitude overrides cleanly', () => {
    const text = formatRecipePlainText(sampleRecipe, {
      multiplier: 2,
      measureMode: 'grams',
      highAltitude: true,
      altitudeFt: 5300,
    })

    expect(text).toContain('Yield: 16 servings (2× batch)')
    expect(text).toContain('Oven: 390°F (High Altitude)')
    expect(text).toContain('Mode: High Altitude (5,300 ft)')
    expect(text).toContain('Units: Weight (g)')
    expect(text).toContain('116 g sour cream')
    expect(text).toContain('[High Altitude: Add 1–2 tbsp extra sour cream or milk for moisture]')
    expect(text).toContain('HIGH ALTITUDE NOTES (5,300 ft)')
  })

  it('formats drink recipes with Glassware, spoons/mL conversion, pluralized yield, and notes', () => {
    const drinkRecipe = {
      ...SAMPLE_POMEGRANATE_WHISKEY_SOUR,
      description: SAMPLE_POMEGRANATE_WHISKEY_SOUR.description ?? null,
      notes: SAMPLE_POMEGRANATE_WHISKEY_SOUR.notes ?? null,
      prepTimeMin: SAMPLE_POMEGRANATE_WHISKEY_SOUR.prepTimeMin ?? null,
      cookTimeMin: SAMPLE_POMEGRANATE_WHISKEY_SOUR.cookTimeMin ?? null,
      ovenTempF: SAMPLE_POMEGRANATE_WHISKEY_SOUR.ovenTempF ?? null,
      panSize: SAMPLE_POMEGRANATE_WHISKEY_SOUR.panSize ?? null,
      scalingNotes: SAMPLE_POMEGRANATE_WHISKEY_SOUR.scalingNotes ?? null,
      altitudeEnabled: false,
      altitudeTempF: null,
      altitudeCookTimeNote: null,
      altitudeNotes: null,
      ingredients: SAMPLE_POMEGRANATE_WHISKEY_SOUR.ingredients.map((i, idx) => ({
        ...i,
        id: `d-${idx}`,
        recipeId: 'r-drink',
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
      steps: SAMPLE_POMEGRANATE_WHISKEY_SOUR.steps.map((s, idx) => ({
        ...s,
        id: `ds-${idx}`,
        recipeId: 'r-drink',
        sectionHeader: s.sectionHeader ?? null,
      })),
    }

    const spoonsText = formatRecipePlainText(drinkRecipe, {
      multiplier: 2,
      measureMode: 'spoons',
      highAltitude: true,
      altitudeFt: 5300,
    })

    expect(spoonsText).toContain('Yield: 2 cocktails (2× batch)')
    expect(spoonsText).toContain('Glassware: Rocks glass')
    expect(spoonsText).toContain('Units: Spoons (tbsp/tsp)')
    expect(spoonsText).toContain('- 8 tbsp bourbon whiskey')
    expect(spoonsText).toContain('- 1 tbsp pure maple syrup')
    expect(spoonsText).toContain('NOTES & VARIATIONS')
    expect(spoonsText).toContain('New York Sour twist')
    expect(spoonsText).not.toContain('Oven:')
    expect(spoonsText).not.toContain('High Altitude')
  })
})
