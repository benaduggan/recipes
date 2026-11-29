const UNICODE_FRACTIONS: Record<string, string> = {
  '⅛': '1/8',
  '¼': '1/4',
  '⅓': '1/3',
  '⅜': '3/8',
  '½': '1/2',
  '⅝': '5/8',
  '⅔': '2/3',
  '¾': '3/4',
  '⅞': '7/8',
}

/**
 * Replaces unicode vulgar fractions with ASCII equivalents, inserting a space
 * after a leading digit (e.g. "1½" -> "1 1/2").
 */
export function normalizeUnicodeFractions(input: string): string {
  let out = input
  for (const [sym, ascii] of Object.entries(UNICODE_FRACTIONS)) {
    out = out.replace(new RegExp(`(\\d)${sym}`, 'g'), `$1 ${ascii}`)
    out = out.replace(new RegExp(sym, 'g'), ascii)
  }
  return out
}

/**
 * Parses kitchen numeric inputs: decimals ("1.5", ".25"), fractions ("1/3"),
 * mixed numbers ("1 1/2"), unicode fractions ("1¼", "½"), and signed numbers ("-10").
 */
export function parseKitchenQuantity(raw: string): number | null {
  let text = normalizeUnicodeFractions(raw.trim())
  if (!text) return null

  let sign = 1
  if (text.startsWith('-')) {
    sign = -1
    text = text.slice(1).trim()
  } else if (text.startsWith('+')) {
    text = text.slice(1).trim()
  }

  // Mixed number: "1 1/2"
  const mixed = text.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/)
  if (mixed) {
    const whole = Number(mixed[1])
    const num = Number(mixed[2])
    const den = Number(mixed[3])
    if (den === 0) return null
    return sign * (whole + num / den)
  }

  // Simple fraction: "3/4"
  const frac = text.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/)
  if (frac) {
    const num = Number(frac[1])
    const den = Number(frac[2])
    if (den === 0) return null
    return sign * (num / den)
  }

  // Plain decimal / integer
  if (/^\d*\.?\d+$/.test(text)) {
    const n = Number(text)
    return Number.isFinite(n) ? sign * n : null
  }

  return null
}

const FRACTIONS: Array<{ value: number; symbol: string }> = [
  { value: 1 / 8, symbol: '⅛' },
  { value: 1 / 4, symbol: '¼' },
  { value: 1 / 3, symbol: '⅓' },
  { value: 3 / 8, symbol: '⅜' },
  { value: 1 / 2, symbol: '½' },
  { value: 5 / 8, symbol: '⅝' },
  { value: 2 / 3, symbol: '⅔' },
  { value: 3 / 4, symbol: '¾' },
  { value: 7 / 8, symbol: '⅞' },
]

const FRACTION_TOLERANCE = 0.04

/**
 * Formats a positive numeric quantity into kitchen-friendly whole numbers & vulgar fractions.
 * Examples:
 * - 0.333 -> "⅓"
 * - 1.25 -> "1¼"
 * - 2.0 -> "2"
 * - 1.67 -> "1⅔"
 */
export function formatKitchenNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return ''

  // Very small values
  if (value < 0.08) {
    return String(Number(value.toFixed(2)))
  }

  // Larger numbers don't need eighths
  if (value >= 20) {
    const rounded = Math.round(value * 2) / 2
    if (Math.abs(rounded - Math.round(rounded)) < 0.01) {
      return String(Math.round(rounded))
    }
    return `${Math.floor(rounded)}½`
  }

  const whole = Math.floor(value)
  const remainder = value - whole

  // Near whole number
  if (remainder < FRACTION_TOLERANCE) {
    return String(whole)
  }
  if (1 - remainder < FRACTION_TOLERANCE) {
    return String(whole + 1)
  }

  // Find closest kitchen fraction
  let best: { value: number; symbol: string } | null = null
  let bestDiff = Infinity
  for (const frac of FRACTIONS) {
    const diff = Math.abs(remainder - frac.value)
    if (diff < bestDiff) {
      bestDiff = diff
      best = frac
    }
  }

  if (best && bestDiff <= FRACTION_TOLERANCE) {
    return whole > 0 ? `${whole}${best.symbol}` : best.symbol
  }

  // Fallback to clean 1-decimal number
  const rounded = Number(value.toFixed(1))
  return String(rounded)
}

export function formatScaledQuantity(
  quantity: number | null | undefined,
  quantityMax: number | null | undefined,
  multiplier: number,
): string {
  if (quantity == null) return ''
  const scaled = quantity * multiplier
  const formattedMin = formatKitchenNumber(scaled)
  if (quantityMax != null && quantityMax > quantity) {
    const formattedMax = formatKitchenNumber(quantityMax * multiplier)
    if (formattedMax && formattedMax !== formattedMin) {
      return `${formattedMin}–${formattedMax}`
    }
  }
  return formattedMin
}

const INVARIANT_UNITS = new Set([
  'tsp',
  'tbsp',
  'oz',
  'fl oz',
  'lb',
  'lbs',
  'g',
  'kg',
  'mg',
  'ml',
  'l',
  'pt',
  'qt',
  'gal',
  'c',
  'in',
  'cm',
  'mm',
])

const UNIT_PLURALS: Record<string, string> = {
  cup: 'cups',
  teaspoon: 'teaspoons',
  tablespoon: 'tablespoons',
  ounce: 'ounces',
  pound: 'pounds',
  gram: 'grams',
  kilogram: 'kilograms',
  milliliter: 'milliliters',
  liter: 'liters',
  pint: 'pints',
  quart: 'quarts',
  gallon: 'gallons',
  can: 'cans',
  box: 'boxes',
  package: 'packages',
  pkg: 'pkgs',
  bag: 'bags',
  jar: 'jars',
  bottle: 'bottles',
  carton: 'cartons',
  container: 'containers',
  stick: 'sticks',
  clove: 'cloves',
  stalk: 'stalks',
  sprig: 'sprigs',
  slice: 'slices',
  piece: 'pieces',
  strip: 'strips',
  sheet: 'sheets',
  leaf: 'leaves',
  pinch: 'pinches',
  dash: 'dashes',
  drop: 'drops',
  handful: 'handfuls',
  bunch: 'bunches',
  head: 'heads',
  ear: 'ears',
  loaf: 'loaves',
  inch: 'inches',
  scoop: 'scoops',
  envelope: 'envelopes',
  packet: 'packets',
  serving: 'servings',
  batch: 'batches',
  pan: 'pans',
  tray: 'trays',
  cocktail: 'cocktails',
  drink: 'drinks',
  glass: 'glasses',
  shot: 'shots',
  mug: 'mugs',
  pitcher: 'pitchers',
  pour: 'pours',
  jigger: 'jiggers',
  barspoon: 'barspoons',
  splash: 'splashes',
  rinse: 'rinses',
  twist: 'twists',
  wedge: 'wedges',
  wheel: 'wheels',
  peel: 'peels',
  cube: 'cubes',
  cookie: 'cookies',
  muffin: 'muffins',
  cupcake: 'cupcakes',
  brownie: 'brownies',
  pancake: 'pancakes',
  waffle: 'waffles',
  bowl: 'bowls',
  portion: 'portions',
}

const UNIT_SINGULARS: Record<string, string> = Object.fromEntries(
  Object.entries(UNIT_PLURALS).map(([s, p]) => [p, s]),
)

export function pluralizeUnit(unit: string | null | undefined, amount: number): string {
  if (!unit) return ''
  const trimmed = unit.trim()
  if (!trimmed) return ''

  const lower = trimmed.toLowerCase()
  if (INVARIANT_UNITS.has(lower)) return trimmed

  // Handle parenthetical units like "(15 oz) can" -> pluralize final word
  const parenMatch = trimmed.match(/^(\([^)]+\)\s+)(.+)$/)
  if (parenMatch) {
    return `${parenMatch[1]}${pluralizeUnit(parenMatch[2], amount)}`
  }

  const isPlural = amount > 1.001
  if (isPlural) {
    if (UNIT_PLURALS[lower]) return matchCase(trimmed, UNIT_PLURALS[lower])
    return trimmed
  } else {
    if (UNIT_SINGULARS[lower]) return matchCase(trimmed, UNIT_SINGULARS[lower])
    return trimmed
  }
}

const UNCOUNTABLE_INGREDIENTS = new Set([
  'salt',
  'pepper',
  'black pepper',
  'butter',
  'sugar',
  'flour',
  'milk',
  'water',
  'oil',
  'olive oil',
  'cream',
  'sour cream',
  'cheese',
  'garlic',
  'ginger',
  'corn',
  'rice',
  'pasta',
  'bread',
  'honey',
  'cinnamon',
  'vanilla',
  'parsley',
  'cilantro',
  'basil',
  'thyme',
  'rosemary',
  'spinach',
  'kale',
  'lettuce',
  'bacon',
  'beef',
  'chicken',
  'pork',
  'tofu',
])

const IRREGULAR_NOUN_PLURALS: Record<string, string> = {
  egg: 'eggs',
  onion: 'onions',
  shallot: 'shallots',
  lemon: 'lemons',
  lime: 'limes',
  orange: 'oranges',
  apple: 'apples',
  banana: 'bananas',
  carrot: 'carrots',
  potato: 'potatoes',
  tomato: 'tomatoes',
  jalapeno: 'jalapenos',
  jalapeño: 'jalapeños',
  pepper: 'peppers',
  'bell pepper': 'bell peppers',
  avocado: 'avocados',
  peach: 'peaches',
  berry: 'berries',
  strawberry: 'strawberries',
  blueberry: 'blueberries',
  cherry: 'cherries',
  radish: 'radishes',
  squash: 'squashes',
  'bay leaf': 'bay leaves',
  'green onion': 'green onions',
  scallion: 'scallions',
  tortilla: 'tortillas',
  bun: 'buns',
  roll: 'rolls',
  biscuit: 'biscuits',
  cracker: 'crackers',
  cookie: 'cookies',
  marshmallow: 'marshmallows',
  anchovy: 'anchovies',
  sausage: 'sausages',
  'chicken breast': 'chicken breasts',
  'chicken thigh': 'chicken thighs',
  'egg white': 'egg whites',
  'egg yolk': 'egg yolks',
  'cinnamon stick': 'cinnamon sticks',
  'mint leaf': 'mint leaves',
  'orange peel': 'orange peels',
  'lemon peel': 'lemon peels',
  'lime peel': 'lime peels',
  'lemon twist': 'lemon twists',
  'orange twist': 'orange twists',
  'lime wedge': 'lime wedges',
  'lemon wedge': 'lemon wedges',
  'ice cube': 'ice cubes',
  pomegranate: 'pomegranates',
}

const IRREGULAR_NOUN_SINGULARS: Record<string, string> = Object.fromEntries(
  Object.entries(IRREGULAR_NOUN_PLURALS).map(([s, p]) => [p, s]),
)

/**
 * Pluralizes or singularizes a unitless count ingredient (e.g., "1 egg" <-> "2 eggs").
 * Leaves uncountable / already-qualified names untouched.
 */
export function pluralizeCountIngredientName(name: string, amount: number): string {
  const trimmed = name.trim()
  if (!trimmed) return trimmed
  const lower = trimmed.toLowerCase()
  if (UNCOUNTABLE_INGREDIENTS.has(lower)) return trimmed

  const isPlural = amount > 1.001

  // Exact or suffix match against common countable cooking nouns
  const map = isPlural ? IRREGULAR_NOUN_PLURALS : IRREGULAR_NOUN_SINGULARS
  if (map[lower]) return matchCase(trimmed, map[lower])

  // Check last 2 words or last word (e.g. "large egg" -> "large eggs")
  const words = trimmed.split(/\s+/)
  if (words.length >= 2) {
    const lastTwo = words.slice(-2).join(' ').toLowerCase()
    if (map[lastTwo]) {
      return [...words.slice(0, -2), matchCase(words.slice(-2).join(' '), map[lastTwo])].join(' ')
    }
  }
  const lastWord = words[words.length - 1]
  const lastLower = lastWord.toLowerCase()
  if (map[lastLower]) {
    return [...words.slice(0, -1), matchCase(lastWord, map[lastLower])].join(' ')
  }

  return trimmed
}

function matchCase(source: string, target: string): string {
  if (source[0] && source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
    return target[0].toUpperCase() + target.slice(1)
  }
  return target
}

export function computeMultiplierFromServings(
  baseServings: number,
  targetServings: number,
): number {
  if (!Number.isFinite(baseServings) || baseServings <= 0) return 1
  if (!Number.isFinite(targetServings) || targetServings <= 0) return 1
  const raw = targetServings / baseServings
  return Math.min(50, Math.max(0.1, raw))
}

export function formatMultiplier(multiplier: number): string {
  const rounded = Math.round(multiplier * 100) / 100
  if (Math.abs(rounded - Math.round(rounded)) < 0.01) {
    return `${Math.round(rounded)}×`
  }
  if (Math.abs(rounded - Math.round(rounded * 10) / 10) < 0.01) {
    return `${(Math.round(rounded * 10) / 10).toFixed(1)}×`
  }
  return `${rounded.toFixed(2)}×`
}

export function formatServingsCount(baseServings: number, multiplier: number): string {
  const scaled = baseServings * multiplier
  return formatKitchenNumber(scaled) || String(Math.round(scaled))
}

export function formatYieldUnit(unit: string | null | undefined, scaledAmount: number): string {
  if (!unit) return scaledAmount > 1.001 ? 'servings' : 'serving'
  return pluralizeUnit(unit, scaledAmount)
}

/**
 * Formats compact yield label for recipe cards (e.g. "Serves 8" for standard servings,
 * "1 cocktail" / "24 cookies" for custom yield units).
 */
export function formatCompactYield(
  servings: number,
  servingsUnit: string | null | undefined,
  multiplier = 1,
): string {
  const scaled = servings * multiplier
  const count = formatServingsCount(servings, multiplier)
  const unitLower = (servingsUnit ?? 'servings').trim().toLowerCase()
  if (unitLower === 'serving' || unitLower === 'servings') {
    return `Serves ${count}`
  }
  return `${count} ${formatYieldUnit(servingsUnit, scaled)}`
}
