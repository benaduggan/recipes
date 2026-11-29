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

  it('converts drink fluid ounces to mL, kitchen spoons (tbsp/tsp), and handles bare oz for drinks', () => {
    const bourbon = {
      quantity: 2,
      quantityMax: null,
      unit: 'fl oz',
      weightGrams: 56,
      weightIsEstimated: true,
      name: 'bourbon whiskey',
      note: null,
    }
    expect(formatIngredientForDisplay(bourbon, 1, 'ml', { recipeType: 'drink' }).amountText).toBe(
      '59 mL',
    )
    expect(
      formatIngredientForDisplay(bourbon, 1, 'spoons', { recipeType: 'drink' }).amountText,
    ).toBe('4 tbsp')
    // Scaling 8x upgrades 16 fl oz -> 2 cups cleanly
    expect(
      formatIngredientForDisplay(bourbon, 8, 'spoons', { recipeType: 'drink' }).amountText,
    ).toBe('2 cups')

    const maple = {
      quantity: 0.25,
      quantityMax: null,
      unit: 'oz',
      weightGrams: null,
      weightIsEstimated: false,
      name: 'pure maple syrup',
      note: null,
    }
    // Under 1 tbsp renders as tsp (0.25 fl oz = 1.5 tsp)
    expect(
      formatIngredientForDisplay(maple, 1, 'spoons', { recipeType: 'drink' }).amountText,
    ).toBe('1½ tsp')
    expect(formatIngredientForDisplay(maple, 1, 'ml', { recipeType: 'drink' }).amountText).toBe(
      '7.5 mL',
    )
    // Bare oz on a drink recipe uses fluid density (312 g/cup -> 9.75 g) rather than dry 7.1 g
    const mapleGrams = formatIngredientForDisplay(maple, 1, 'grams', { recipeType: 'drink' })
    expect(mapleGrams.amountText).toBe('~9.8 g')
    expect(mapleGrams.isEstimatedWeight).toBe(true)

    expect(lookupGramsPerCup('bourbon whiskey')).toBe(222)
    expect(lookupGramsPerCup('fresh pomegranate juice')).toBe(248)
    expect(lookupGramsPerCup('triple sec')).toBe(246)
    expect(lookupGramsPerCup('simple syrup')).toBe(295)
  })
})
