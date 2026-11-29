import { describe, expect, it } from 'vitest'
import {
  hydrateIngredientItems,
  hydrateStepItems,
  parseQuantityInput,
  serializeIngredientItems,
  serializeStepItems,
} from '@/lib/editor-lists'

describe('editor-lists section hydration, serialization & fraction parsing', () => {
  it('parses decimals, ascii fractions, mixed numbers, and unicode fractions', () => {
    expect(parseQuantityInput('2')).toBe(2)
    expect(parseQuantityInput('0.75')).toBe(0.75)
    expect(parseQuantityInput('3/4')).toBe(0.75)
    expect(parseQuantityInput('1 1/2')).toBe(1.5)
    expect(parseQuantityInput('¾')).toBe(0.75)
    expect(parseQuantityInput('1½')).toBe(1.5)
    expect(parseQuantityInput('')).toBeNull()
  })

  it('round-trips ingredients with interleaved section headers and reflects reorders across sections', () => {
    const items = hydrateIngredientItems([
      { sectionHeader: null, quantity: 2, unit: 'fl oz', name: 'bourbon whiskey' },
      { sectionHeader: 'Optional & Garnish', quantity: 1, unit: null, name: 'egg white' },
      { sectionHeader: 'Optional & Garnish', quantity: null, unit: null, name: 'orange peel' },
    ])

    expect(items.map((i) => i.kind)).toEqual(['ingredient', 'section', 'ingredient', 'ingredient'])
    expect(items[1].kind === 'section' ? items[1].title : null).toBe('Optional & Garnish')

    // Move "egg white" above the section header -> loses sectionHeader on serialize
    const reordered = [items[0], items[2], items[1], items[3]]
    const serialized = serializeIngredientItems(reordered)
    expect(serialized.map((i) => ({ name: i.name, sectionHeader: i.sectionHeader }))).toEqual([
      { name: 'bourbon whiskey', sectionHeader: null },
      { name: 'egg white', sectionHeader: null },
      { name: 'orange peel', sectionHeader: 'Optional & Garnish' },
    ])
  })

  it('round-trips instruction steps with section headers cleanly', () => {
    const items = hydrateStepItems([
      { sectionHeader: 'Base', body: 'Melt butter and sugar.' },
      { sectionHeader: 'Base', body: 'Pour into dish.' },
      { sectionHeader: 'Bake', body: 'Bake at 350°F.' },
    ])

    expect(items.map((i) => i.kind)).toEqual(['section', 'step', 'step', 'section', 'step'])
    const serialized = serializeStepItems(items)
    expect(serialized).toEqual([
      { sortOrder: 0, sectionHeader: 'Base', body: 'Melt butter and sugar.' },
      { sortOrder: 1, sectionHeader: 'Base', body: 'Pour into dish.' },
      { sortOrder: 2, sectionHeader: 'Bake', body: 'Bake at 350°F.' },
    ])
  })
})
