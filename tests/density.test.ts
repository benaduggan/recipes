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

  it('matches longest whole-word pantry keyword so short words never shadow distinct staples', () => {
    expect(lookupGramsPerCup('buttermilk')).toBe(245)
    expect(lookupGramsPerCup('peanut butter')).toBe(258)
    expect(lookupGramsPerCup('almond butter')).toBe(258)
    expect(lookupGramsPerCup('boiling water')).toBe(237)
    expect(lookupGramsPerCup('chickpeas')).toBe(172)
    expect(lookupGramsPerCup('rice vinegar')).toBe(240)
    expect(lookupGramsPerCup('ginger beer')).toBe(237)
    expect(lookupGramsPerCup('ginger ale')).toBe(237)
    expect(lookupGramsPerCup('unsalted chicken broth')).toBe(240)
    expect(lookupGramsPerCup('milk chocolate chips')).toBe(170)
    expect(lookupGramsPerCup('fresh ginger')).toBeNull()
  })

  it('collapses equal rounded ranges and handles ultra-tiny spoon amounts cleanly', () => {
    const tiny = formatIngredientForDisplay(
      {
        quantity: 0.001,
        quantityMax: null,
        unit: 'cup',
        weightGrams: null,
        weightIsEstimated: false,
        name: 'lime juice',
        note: null,
      },
      1,
      'spoons',
      { recipeType: 'drink' },
    )
    expect(tiny.amountText).toBe('1 pinch')

    const narrowRange = formatIngredientForDisplay(
      {
        quantity: 10,
        quantityMax: 10.2,
        unit: 'g',
        weightGrams: null,
        weightIsEstimated: false,
        name: 'salt',
        note: null,
      },
      1,
      'grams',
    )
    expect(narrowRange.amountText).toBe('10 g')
  })
})

describe('smart automatic unit stepping in volume mode', () => {
  const ing = (
    quantity: number,
    unit: string | null,
    name = 'sugar',
    quantityMax: number | null = null,
  ) => ({
    quantity,
    quantityMax,
    unit,
    weightGrams: null,
    weightIsEstimated: false,
    name,
    note: null,
  })

  it('steps impractically tiny cup amounts down to teaspoons or pinch', () => {
    // 0.003 cups = 0.144 tsp -> ⅛ tsp even at 1×
    const tiny = formatIngredientForDisplay(ing(0.003, 'cups', 'cayenne pepper'), 1, 'volume')
    expect(tiny.amountText).toBe('⅛ tsp')
    expect(tiny.unitStepped).toBe(true)

    // Ultra-tiny < 0.08 tsp -> 1 pinch
    const micro = formatIngredientForDisplay(ing(0.001, 'cup', 'salt'), 1, 'volume')
    expect(micro.amountText).toBe('1 pinch')
    expect(micro.unitStepped).toBe(true)

    // 0.5× of ¼ cup = ⅛ cup -> 2 tbsp
    const halvedQuarter = formatIngredientForDisplay(ing(0.25, 'cup', 'sugar'), 0.5, 'volume')
    expect(halvedQuarter.amountText).toBe('2 tbsp')
    expect(halvedQuarter.unitStepped).toBe(true)

    // Respects explicit ⅛ cup at 1×
    const explicitEighth = formatIngredientForDisplay(ing(0.125, 'cup', 'milk'), 1, 'volume')
    expect(explicitEighth.amountText).toBe('⅛ cup')
    expect(explicitEighth.unitStepped).toBe(false)
  })

  it('steps tbsp and tsp up only when hitting clean kitchen fractions', () => {
    // 2× of 2 tbsp = 4 tbsp -> ¼ cup
    expect(formatIngredientForDisplay(ing(2, 'tbsp', 'butter'), 2, 'volume').amountText).toBe(
      '¼ cup',
    )
    // 2× of 2.5 tbsp = 5 tbsp -> stays 5 tbsp (not 0.3 cups)
    expect(formatIngredientForDisplay(ing(2.5, 'tbsp', 'flour'), 2, 'volume').amountText).toBe(
      '5 tbsp',
    )
    // 3× of 1 tsp = 3 tsp -> 1 tbsp
    expect(formatIngredientForDisplay(ing(1, 'tsp', 'vanilla'), 3, 'volume').amountText).toBe(
      '1 tbsp',
    )
    // 2× of 2 tsp = 4 tsp -> stays 4 tsp (not 1⅓ tbsp)
    expect(formatIngredientForDisplay(ing(2, 'tsp', 'baking powder'), 2, 'volume').amountText).toBe(
      '4 tsp',
    )
    // 6× of 2 tsp = 12 tsp -> ¼ cup
    expect(formatIngredientForDisplay(ing(2, 'tsp', 'lemon juice'), 6, 'volume').amountText).toBe(
      '¼ cup',
    )
    // 0.5× of 1 tbsp = 0.5 tbsp -> 1½ tsp
    expect(formatIngredientForDisplay(ing(1, 'tbsp', 'soy sauce'), 0.5, 'volume').amountText).toBe(
      '1½ tsp',
    )
  })

  it('handles butter sticks, drink fl oz, mass units, metric units, and ranges cleanly', () => {
    // Butter sticks stay sticks >= ¼ stick, step down when tiny
    expect(formatIngredientForDisplay(ing(1, 'stick', 'unsalted butter'), 0.5, 'volume').amountText).toBe(
      '½ stick',
    )
    expect(formatIngredientForDisplay(ing(1, 'stick', 'unsalted butter'), 0.125, 'volume').amountText).toBe(
      '1 tbsp',
    )
    expect(formatIngredientForDisplay(ing(1, 'stick', 'unsalted butter'), 0.0625, 'volume').amountText).toBe(
      '1½ tsp',
    )
    // Non-butter sticks are never stepped
    expect(formatIngredientForDisplay(ing(1, 'stick', 'cinnamon'), 0.2, 'volume').amountText).toBe(
      '0.2 stick',
    )

    // Dry oz -> lb when scaled cleanly; drink oz stays oz
    expect(formatIngredientForDisplay(ing(8, 'oz', 'cream cheese'), 2, 'volume').amountText).toBe(
      '1 lb',
    )
    expect(
      formatIngredientForDisplay(ing(2, 'oz', 'bourbon'), 8, 'volume', { recipeType: 'drink' })
        .amountText,
    ).toBe('16 oz')

    // Metric volume & weight
    expect(formatIngredientForDisplay(ing(1, 'L', 'water'), 0.25, 'volume').amountText).toBe(
      '250 mL',
    )
    expect(formatIngredientForDisplay(ing(500, 'mL', 'broth'), 3, 'volume').amountText).toBe(
      '1.5 L',
    )
    expect(formatIngredientForDisplay(ing(1, 'kg', 'flour'), 0.25, 'volume').amountText).toBe(
      '250 g',
    )
    expect(formatIngredientForDisplay(ing(500, 'g', 'flour'), 3, 'volume').amountText).toBe(
      '1500 g',
    )

    // Unified range stepping: 0.5× of ¼–½ cup -> 2–4 tbsp
    expect(
      formatIngredientForDisplay(ing(0.25, 'cup', 'cream', 0.5), 0.5, 'volume').amountText,
    ).toBe('2–4 tbsp')
  })
})
