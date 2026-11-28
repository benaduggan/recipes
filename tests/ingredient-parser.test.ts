import { describe, expect, it } from 'vitest'
import { parseIngredientLine } from '@/lib/ingredient-parser'

describe('quick-add ingredient line parser', () => {
  it('splits quantity, unit, name, and comma prep note', () => {
    const parsed = parseIngredientLine('4 tbsp unsalted butter, melted')
    expect(parsed.quantity).toBe(4)
    expect(parsed.unit).toBe('tbsp')
    expect(parsed.name).toBe('unsalted butter')
    expect(parsed.note).toBe('melted')
    expect(parsed.weightGrams).toBeCloseTo(56.8, 0)
  })

  it('handles mixed fractions and plural units', () => {
    const parsed = parseIngredientLine('1 1/2 cups all-purpose flour')
    expect(parsed.quantity).toBe(1.5)
    expect(parsed.unit).toBe('cup')
    expect(parsed.name).toBe('all-purpose flour')
    expect(parsed.weightGrams).toBe(180)
  })

  it('handles unicode fractions and parenthetical notes', () => {
    const parsed = parseIngredientLine('½ cup sour cream (room temp)')
    expect(parsed.quantity).toBe(0.5)
    expect(parsed.unit).toBe('cup')
    expect(parsed.name).toBe('sour cream')
    expect(parsed.note).toBe('room temp')
  })

  it('handles quantity ranges', () => {
    const parsed = parseIngredientLine('1-2 tsp kosher salt')
    expect(parsed.quantity).toBe(1)
    expect(parsed.quantityMax).toBe(2)
    expect(parsed.unit).toBe('tsp')
    expect(parsed.name).toBe('kosher salt')
  })

  it('handles parenthetical container units like (15 oz) can', () => {
    const parsed = parseIngredientLine('1 (15 oz) can creamed corn')
    expect(parsed.quantity).toBe(1)
    expect(parsed.unit).toBe('(15 oz) can')
    expect(parsed.name).toBe('creamed corn')
  })
})
