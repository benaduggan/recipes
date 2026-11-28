import { describe, expect, it } from 'vitest'
import {
  formatIngredientForDisplay,
  lookupGramsPerCup,
  resolveBaseWeightGrams,
} from '@/lib/density'

describe('3-tier weight conversion & pantry density table', () => {
  it('distinguishes densities of flour, sugar, butter, and sour cream', () => {
    expect(lookupGramsPerCup('all-purpose flour')).toBe(120)
    expect(lookupGramsPerCup('granulated sugar')).toBe(200)
    expect(lookupGramsPerCup('unsalted butter')).toBe(227)
    expect(lookupGramsPerCup('sour cream')).toBe(230)
  })

  it('Tier 1: prefers explicit weightGrams over pantry lookup', () => {
    const fmt = formatIngredientForDisplay(
      {
        quantity: 1,
        quantityMax: null,
        unit: 'cup',
        weightGrams: 125,
        weightIsEstimated: false,
        name: 'all-purpose flour',
        note: 'sifted',
      },
      2,
      'grams',
    )
    expect(fmt.amountText).toBe('250 g')
    expect(fmt.isEstimatedWeight).toBe(false)
    expect(fmt.isWeightMode).toBe(true)
  })

  it('Tier 2: converts direct mass units accurately without estimate tilde', () => {
    const res = resolveBaseWeightGrams({
      quantity: 8,
      unit: 'oz',
      weightGrams: null,
      name: 'cream cheese',
    })
    expect(res).not.toBeNull()
    expect(res!.isEstimated).toBe(false)
    expect(Math.round(res!.grams)).toBe(227)
  })

  it('Tier 3: uses pantry density table with ~ estimate indicator for volume items', () => {
    const fmt = formatIngredientForDisplay(
      {
        quantity: 0.25,
        quantityMax: null,
        unit: 'cup',
        weightGrams: null,
        weightIsEstimated: false,
        name: 'unsalted butter',
        note: 'melted',
      },
      1,
      'grams',
    )
    expect(fmt.amountText).toBe('~57 g')
    expect(fmt.isEstimatedWeight).toBe(true)

    const fmtOz = formatIngredientForDisplay(
      {
        quantity: 0.5,
        quantityMax: null,
        unit: 'cup',
        weightGrams: null,
        weightIsEstimated: false,
        name: 'unsalted butter',
        note: null,
      },
      1,
      'ounces',
    )
    expect(fmtOz.amountText).toBe('~4 oz')
  })

  it('Tier 4: gracefully passes through count-based and canned items in weight mode', () => {
    const eggFmt = formatIngredientForDisplay(
      {
        quantity: 1,
        quantityMax: null,
        unit: null,
        weightGrams: null,
        weightIsEstimated: false,
        name: 'large egg',
        note: 'beaten',
      },
      2,
      'grams',
    )
    expect(eggFmt.isWeightMode).toBe(false)
    expect(eggFmt.amountText).toBe('2')
    expect(eggFmt.nameText).toBe('large eggs')

    const canFmt = formatIngredientForDisplay(
      {
        quantity: 1,
        quantityMax: null,
        unit: '(15 oz) can',
        weightGrams: null,
        weightIsEstimated: false,
        name: 'creamed corn',
        note: null,
      },
      2,
      'grams',
    )
    expect(canFmt.isWeightMode).toBe(false)
    expect(canFmt.amountText).toBe('2 (15 oz) cans')
  })
})
