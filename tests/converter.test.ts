import { describe, expect, it } from 'vitest'
import {
  CONVERTER_INGREDIENTS,
  convertTemperature,
  convertVolume,
  convertWeight,
  parseKitchenQuantity,
} from '@/lib/converter'

describe('Quick Measurement Converter utilities', () => {
  it('parses decimals, fractions, mixed numbers, unicode fractions, and signed temps', () => {
    expect(parseKitchenQuantity('1.5')).toBe(1.5)
    expect(parseKitchenQuantity('.25')).toBe(0.25)
    expect(parseKitchenQuantity('1/3')).toBeCloseTo(1 / 3, 5)
    expect(parseKitchenQuantity('1 1/2')).toBe(1.5)
    expect(parseKitchenQuantity('1¼')).toBe(1.25)
    expect(parseKitchenQuantity('⅔')).toBeCloseTo(2 / 3, 5)
    expect(parseKitchenQuantity('-10')).toBe(-10)
    expect(parseKitchenQuantity('0')).toBe(0)
    expect(parseKitchenQuantity('')).toBeNull()
    expect(parseKitchenQuantity('1/0')).toBeNull()
    expect(parseKitchenQuantity('abc')).toBeNull()
  })

  it('converts volume to multi-unit equivalents and surfaces best kitchen fit', () => {
    const tiny = convertVolume(0.003, 'cup')
    expect(tiny.bestKitchenFit).toBe('⅛ tsp')

    const quarterCup = convertVolume(0.25, 'cup')
    expect(quarterCup.bestKitchenFit).toBe('¼ cup')
    expect(quarterCup.rows.find((r) => r.key === 'tbsp')?.formatted).toBe('4 tbsp')
    expect(quarterCup.rows.find((r) => r.key === 'tsp')?.formatted).toBe('12 tsp')
    expect(quarterCup.rows.find((r) => r.key === 'fl_oz')?.formatted).toBe('2 fl oz')
    expect(quarterCup.rows.find((r) => r.key === 'ml')?.formatted).toBe('59 mL')

    // With flour selected, estimates grams & oz
    const flour = CONVERTER_INGREDIENTS.find((i) => i.id === 'all-purpose flour')!
    const flourCup = convertVolume(1, 'cup', flour)
    expect(flourCup.weightRows.find((r) => r.key === 'g')?.formatted).toBe('~120 g')

    // Butter sticks automatically include butter weight estimate
    const oneStick = convertVolume(1, 'stick')
    expect(oneStick.rows.find((r) => r.key === 'cup')?.formatted).toBe('½ cup')
    expect(oneStick.rows.find((r) => r.key === 'tbsp')?.formatted).toBe('8 tbsp')
    expect(oneStick.weightRows.find((r) => r.key === 'g')?.formatted).toBe('~114 g')
  })

  it('converts weight to multi-unit equivalents and optional ingredient volume', () => {
    const flour = CONVERTER_INGREDIENTS.find((i) => i.id === 'all-purpose flour')!
    const res = convertWeight(120, 'g', flour)
    expect(res.rows.find((r) => r.key === 'g')?.formatted).toBe('120 g')
    expect(res.rows.find((r) => r.key === 'oz')?.formatted).toBe('4.23 oz')
    expect(res.bestVolumeFit).toBe('1 cup')
    expect(res.volumeRows.find((r) => r.key === 'cup')?.formatted).toBe('~1 cup')
  })

  it('converts Fahrenheit <-> Celsius and computes convection offset', () => {
    const f350 = convertTemperature(350, 'F')
    expect(f350.fahrenheit).toBe(350)
    expect(f350.celsius).toBe(177)
    expect(f350.convectionF).toBe(325)
    expect(f350.convectionC).toBe(162)

    const c180 = convertTemperature(180, 'C')
    expect(c180.fahrenheit).toBe(356)
    expect(c180.celsius).toBe(180)
  })
})
