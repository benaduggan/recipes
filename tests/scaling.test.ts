import { describe, expect, it } from 'vitest'
import {
  computeMultiplierFromServings,
  formatCompactYield,
  formatKitchenNumber,
  formatMultiplier,
  formatScaledQuantity,
  formatYieldUnit,
  pluralizeCountIngredientName,
  pluralizeUnit,
} from '@/lib/scaling'

describe('scaling & kitchen fraction formatting', () => {
  it('formats common kitchen decimals into vulgar fractions', () => {
    expect(formatKitchenNumber(0.125)).toBe('⅛')
    expect(formatKitchenNumber(0.25)).toBe('¼')
    expect(formatKitchenNumber(0.333)).toBe('⅓')
    expect(formatKitchenNumber(0.5)).toBe('½')
    expect(formatKitchenNumber(0.667)).toBe('⅔')
    expect(formatKitchenNumber(0.75)).toBe('¾')
    expect(formatKitchenNumber(1.25)).toBe('1¼')
    expect(formatKitchenNumber(1.67)).toBe('1⅔')
    expect(formatKitchenNumber(2)).toBe('2')
    expect(formatKitchenNumber(2.99)).toBe('3')
  })

  it('scales quantity ranges cleanly', () => {
    expect(formatScaledQuantity(1, 2, 1.5)).toBe('1½–3')
    expect(formatScaledQuantity(0.5, 1, 0.5)).toBe('¼–½')
    expect(formatScaledQuantity(null, null, 2)).toBe('')
  })

  it('pluralizes and singularizes cooking units including parenthetical containers', () => {
    expect(pluralizeUnit('cup', 1)).toBe('cup')
    expect(pluralizeUnit('cup', 2)).toBe('cups')
    expect(pluralizeUnit('cups', 0.5)).toBe('cup')
    expect(pluralizeUnit('(15 oz) can', 1)).toBe('(15 oz) can')
    expect(pluralizeUnit('(15 oz) can', 2)).toBe('(15 oz) cans')
    expect(pluralizeUnit('tbsp', 4)).toBe('tbsp')
    expect(pluralizeUnit('box', 3)).toBe('boxes')
  })

  it('pluralizes countable unitless ingredients while preserving mass nouns', () => {
    expect(pluralizeCountIngredientName('large egg', 1)).toBe('large egg')
    expect(pluralizeCountIngredientName('large egg', 2)).toBe('large eggs')
    expect(pluralizeCountIngredientName('eggs', 1)).toBe('egg')
    expect(pluralizeCountIngredientName('bay leaf', 3)).toBe('bay leaves')
    expect(pluralizeCountIngredientName('kosher salt', 2)).toBe('kosher salt')
    expect(pluralizeCountIngredientName('salt', 3)).toBe('salt')
  })

  it('computes multipliers from target servings', () => {
    expect(computeMultiplierFromServings(6, 10)).toBeCloseTo(1.6667, 3)
    expect(formatMultiplier(1.6667)).toBe('1.67×')
    expect(formatMultiplier(2)).toBe('2×')
    expect(formatMultiplier(1.5)).toBe('1.5×')
  })

  it('pluralizes yield units, compact yields, and drink countable nouns', () => {
    expect(formatYieldUnit('cocktail', 1)).toBe('cocktail')
    expect(formatYieldUnit('cocktail', 2)).toBe('cocktails')
    expect(formatCompactYield(8, 'servings')).toBe('Serves 8')
    expect(formatCompactYield(1, 'cocktail')).toBe('1 cocktail')
    expect(formatCompactYield(1, 'cocktail', 4)).toBe('4 cocktails')
    expect(pluralizeCountIngredientName('egg white', 1)).toBe('egg white')
    expect(pluralizeCountIngredientName('egg white', 2)).toBe('egg whites')
  })
})
