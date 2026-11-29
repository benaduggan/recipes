import type { RecipeType } from './types'
import { lookupGramsPerCup, resolveBaseWeightGrams } from './density'
import { normalizeUnicodeFractions, parseKitchenQuantity } from './scaling'

export interface ParsedIngredientLine {
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  weightGrams: number | null
  weightIsEstimated: boolean
  name: string
  note: string | null
}

const KNOWN_UNITS = new Set([
  'cup',
  'cups',
  'c',
  'tbsp',
  'tbs',
  'tablespoon',
  'tablespoons',
  'tsp',
  'teaspoon',
  'teaspoons',
  'oz',
  'ounce',
  'ounces',
  'fl oz',
  'lb',
  'lbs',
  'pound',
  'pounds',
  'g',
  'gram',
  'grams',
  'kg',
  'kilogram',
  'kilograms',
  'ml',
  'milliliter',
  'milliliters',
  'l',
  'liter',
  'liters',
  'pint',
  'pints',
  'pt',
  'quart',
  'quarts',
  'qt',
  'gallon',
  'gallons',
  'gal',
  'can',
  'cans',
  'box',
  'boxes',
  'package',
  'packages',
  'pkg',
  'bag',
  'bags',
  'jar',
  'jars',
  'bottle',
  'bottles',
  'stick',
  'sticks',
  'clove',
  'cloves',
  'stalk',
  'stalks',
  'sprig',
  'sprigs',
  'slice',
  'slices',
  'piece',
  'pieces',
  'pinch',
  'pinches',
  'dash',
  'dashes',
  'bunch',
  'bunches',
  'head',
  'heads',
  'ear',
  'ears',
  'loaf',
  'loaves',
  'sheet',
  'sheets',
  'envelope',
  'envelopes',
  'packet',
  'packets',
  'handful',
  'handfuls',
  'drop',
  'drops',
  'jigger',
  'jiggers',
  'barspoon',
  'barspoons',
  'splash',
  'splashes',
  'rinse',
  'rinses',
  'twist',
  'twists',
  'wedge',
  'wedges',
  'wheel',
  'wheels',
  'peel',
  'peels',
  'cube',
  'cubes',
  'shot',
  'shots',
])

const UNIT_CANONICAL: Record<string, string> = {
  cups: 'cup',
  c: 'cup',
  tablespoons: 'tbsp',
  tablespoon: 'tbsp',
  tbs: 'tbsp',
  teaspoons: 'tsp',
  teaspoon: 'tsp',
  ounces: 'oz',
  ounce: 'oz',
  pounds: 'lb',
  pound: 'lb',
  lbs: 'lb',
  grams: 'g',
  gram: 'g',
  kilograms: 'kg',
  kilogram: 'kg',
  milliliters: 'ml',
  milliliter: 'ml',
  liters: 'L',
  liter: 'L',
  pints: 'pint',
  pt: 'pint',
  quarts: 'quart',
  qt: 'quart',
  gallons: 'gallon',
  gal: 'gallon',
  cans: 'can',
  boxes: 'box',
  packages: 'package',
  pkg: 'package',
  bags: 'bag',
  jars: 'jar',
  bottles: 'bottle',
  sticks: 'stick',
  cloves: 'clove',
  stalks: 'stalk',
  sprigs: 'sprig',
  slices: 'slice',
  pieces: 'piece',
  pinches: 'pinch',
  dashes: 'dash',
  bunches: 'bunch',
  heads: 'head',
  ears: 'ear',
  loaves: 'loaf',
  sheets: 'sheet',
  envelopes: 'envelope',
  packets: 'packet',
  handfuls: 'handful',
  drops: 'drop',
  jiggers: 'jigger',
  barspoons: 'barspoon',
  splashes: 'splash',
  rinses: 'rinse',
  twists: 'twist',
  wedges: 'wedge',
  wheels: 'wheel',
  peels: 'peel',
  cubes: 'cube',
  shots: 'shot',
}

/**
 * Quick-add parser: splits e.g. "4 tbsp unsalted butter, melted"
 * into structured { quantity, quantityMax, unit, weightGrams, name, note }.
 * When `options.recipeType === 'drink'`, bare `oz` is normalized to `fl oz`.
 */
export function parseIngredientLine(
  rawLine: string,
  options?: { recipeType?: RecipeType },
): ParsedIngredientLine {
  let text = normalizeUnicodeFractions(rawLine.trim().replace(/^[-•*]\s*/, ''))

  let quantity: number | null = null
  let quantityMax: number | null = null
  let unit: string | null = null

  // Match leading range: "1-2 ..." or "1 to 2 ..." or "1/2-3/4 ..."
  const numPattern = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?)'
  const rangeMatch = text.match(
    new RegExp(`^(${numPattern})\\s*(?:[-–—]|to)\\s*(${numPattern})\\s+(.*)$`, 'i'),
  )

  if (rangeMatch) {
    quantity = parseKitchenQuantity(rangeMatch[1])
    quantityMax = parseKitchenQuantity(rangeMatch[2])
    text = rangeMatch[3].trim()
  } else {
    const singleMatch = text.match(new RegExp(`^(${numPattern})\\s+(.*)$`))
    if (singleMatch) {
      quantity = parseKitchenQuantity(singleMatch[1])
      text = singleMatch[2].trim()
    }
  }

  // Handle parenthetical container unit: "(15 oz) can creamed corn"
  const parenUnitMatch = text.match(/^(\([^)]+\)\s+(?:can|cans|box|boxes|jar|jars|package|packages|pkg|bag|bags|bottle|bottles))\s+(.*)$/i)
  if (parenUnitMatch) {
    const rawParenUnit = parenUnitMatch[1].trim()
    unit = rawParenUnit.replace(/\b(cans|boxes|jars|packages|bags|bottles)\b/i, (m) => {
      const lower = m.toLowerCase()
      return UNIT_CANONICAL[lower] ?? m
    })
    text = parenUnitMatch[2].trim()
  } else if (/^fl\.?\s*oz\.?\s+/i.test(text)) {
    unit = 'fl oz'
    text = text.replace(/^fl\.?\s*oz\.?\s+/i, '').trim()
  } else {
    // Check first word as known unit (with optional trailing period)
    const firstWordMatch = text.match(/^([a-zA-Z]+)\.?\s+(?:of\s+)?(.*)$/)
    if (firstWordMatch) {
      const candidate = firstWordMatch[1].toLowerCase()
      if (KNOWN_UNITS.has(candidate)) {
        unit = UNIT_CANONICAL[candidate] ?? candidate
        text = firstWordMatch[2].trim()
      }
    }
  }

  // Extract trailing prep note after comma, e.g. "unsalted butter, melted"
  let name = text
  let note: string | null = null

  const commaIdx = text.indexOf(',')
  if (commaIdx > 0) {
    name = text.slice(0, commaIdx).trim()
    note = text.slice(commaIdx + 1).trim() || null
  } else {
    // Or trailing parenthetical note: "sour cream (room temp)"
    const parenNote = text.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
    if (parenNote && parenNote[1].trim()) {
      name = parenNote[1].trim()
      note = parenNote[2].trim() || null
    }
  }

  // For drinks, bare "oz" refers to fluid ounces
  if (options?.recipeType === 'drink' && unit === 'oz') {
    unit = 'fl oz'
  }

  // Auto-estimate weightGrams if we have density data for convenience
  let weightGrams: number | null = null
  let weightIsEstimated = false
  const resolved = resolveBaseWeightGrams(
    {
      quantity,
      quantityMax,
      unit,
      weightGrams: null,
      name,
    },
    { treatOzAsFluid: options?.recipeType === 'drink' },
  )
  if (resolved) {
    // Only pre-fill weightGrams when exact mass unit or known pantry staple
    if (!resolved.isEstimated || lookupGramsPerCup(name) != null) {
      weightGrams = Math.round(resolved.grams * 10) / 10
      weightIsEstimated = resolved.isEstimated
    }
  }

  return {
    quantity,
    quantityMax,
    unit,
    weightGrams,
    weightIsEstimated,
    name: name || rawLine.trim(),
    note,
  }
}
