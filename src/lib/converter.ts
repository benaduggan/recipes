import { PANTRY_DENSITY_TABLE, lookupGramsPerCup } from './density'
import { formatKitchenNumber, pluralizeUnit } from './scaling'

export type ConverterTab = 'volume' | 'weight' | 'temp'

export type VolumeUnitKey =
  | 'tsp'
  | 'tbsp'
  | 'fl_oz'
  | 'cup'
  | 'pint'
  | 'quart'
  | 'ml'
  | 'l'
  | 'stick'

export type WeightUnitKey = 'g' | 'kg' | 'oz' | 'lb'
export type TempUnitKey = 'F' | 'C'

export interface UnitDef<K extends string> {
  key: K
  label: string
  shortLabel: string
  /** Factor to canonical base unit (US cups for volume, grams for weight). */
  toBase: number
  isMetric?: boolean
}

export const ML_PER_CUP = 236.588
export const GRAMS_PER_OZ = 28.3495
export const GRAMS_PER_LB = 453.592

export const VOLUME_UNITS: UnitDef<VolumeUnitKey>[] = [
  { key: 'tsp', label: 'Teaspoons (tsp)', shortLabel: 'tsp', toBase: 1 / 48 },
  { key: 'tbsp', label: 'Tablespoons (tbsp)', shortLabel: 'tbsp', toBase: 1 / 16 },
  { key: 'fl_oz', label: 'Fluid ounces (fl oz)', shortLabel: 'fl oz', toBase: 1 / 8 },
  { key: 'cup', label: 'Cups', shortLabel: 'cup', toBase: 1 },
  { key: 'pint', label: 'Pints (pt)', shortLabel: 'pt', toBase: 2 },
  { key: 'quart', label: 'Quarts (qt)', shortLabel: 'qt', toBase: 4 },
  { key: 'ml', label: 'Milliliters (mL)', shortLabel: 'mL', toBase: 1 / ML_PER_CUP, isMetric: true },
  { key: 'l', label: 'Liters (L)', shortLabel: 'L', toBase: 1000 / ML_PER_CUP, isMetric: true },
  { key: 'stick', label: 'Butter sticks', shortLabel: 'stick', toBase: 0.5 },
]

export const WEIGHT_UNITS: UnitDef<WeightUnitKey>[] = [
  { key: 'g', label: 'Grams (g)', shortLabel: 'g', toBase: 1, isMetric: true },
  { key: 'kg', label: 'Kilograms (kg)', shortLabel: 'kg', toBase: 1000, isMetric: true },
  { key: 'oz', label: 'Ounces (oz)', shortLabel: 'oz', toBase: GRAMS_PER_OZ },
  { key: 'lb', label: 'Pounds (lb)', shortLabel: 'lb', toBase: GRAMS_PER_LB },
]

export interface PantryIngredientOption {
  id: string
  label: string
  gramsPerCup: number
}

/**
 * Curated pantry options derived directly from PANTRY_DENSITY_TABLE for volume <-> weight conversion.
 * Common baking/cooking staples are prioritized first.
 */
const PRIORITY_INGREDIENTS: Array<{ label: string; keyword: string }> = [
  { label: 'Water / Neutral liquid', keyword: 'water' },
  { label: 'All-purpose flour', keyword: 'all-purpose flour' },
  { label: 'Bread flour', keyword: 'bread flour' },
  { label: 'Cake flour', keyword: 'cake flour' },
  { label: 'Whole wheat flour', keyword: 'whole wheat flour' },
  { label: 'Almond flour', keyword: 'almond flour' },
  { label: 'Granulated sugar', keyword: 'granulated sugar' },
  { label: 'Brown sugar (packed)', keyword: 'brown sugar' },
  { label: 'Powdered sugar', keyword: 'powdered sugar' },
  { label: 'Butter', keyword: 'butter' },
  { label: 'Olive / Vegetable oil', keyword: 'olive oil' },
  { label: 'Milk', keyword: 'whole milk' },
  { label: 'Heavy cream', keyword: 'heavy cream' },
  { label: 'Sour cream', keyword: 'sour cream' },
  { label: 'Greek yogurt', keyword: 'greek yogurt' },
  { label: 'Honey', keyword: 'honey' },
  { label: 'Maple syrup', keyword: 'maple syrup' },
  { label: 'Rolled oats', keyword: 'rolled oats' },
  { label: 'White rice (uncooked)', keyword: 'white rice' },
  { label: 'Cocoa powder', keyword: 'cocoa powder' },
  { label: 'Chocolate chips', keyword: 'chocolate chips' },
  { label: 'Cornstarch', keyword: 'cornstarch' },
  { label: 'Kosher salt', keyword: 'kosher salt' },
  { label: 'Table salt', keyword: 'table salt' },
  { label: 'Baking powder', keyword: 'baking powder' },
  { label: 'Baking soda', keyword: 'baking soda' },
  { label: 'Peanut butter', keyword: 'peanut butter' },
  { label: 'Shredded cheese', keyword: 'cheddar' },
  { label: 'Parmesan (grated)', keyword: 'parmesan' },
]

export const CONVERTER_INGREDIENTS: PantryIngredientOption[] = PRIORITY_INGREDIENTS.map(
  ({ label, keyword }) => {
    const match = PANTRY_DENSITY_TABLE.find((entry) => entry.keywords.includes(keyword))
    return {
      id: keyword,
      label,
      gramsPerCup: match?.gramsPerCup ?? 237,
    }
  },
)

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
 * Parses kitchen numeric inputs: decimals ("1.5", ".25"), fractions ("1/3"),
 * mixed numbers ("1 1/2"), unicode fractions ("1¼", "½"), and signed numbers ("-10").
 */
export function parseKitchenQuantity(raw: string): number | null {
  let text = raw.trim()
  if (!text) return null

  // Replace unicode vulgar fractions, inserting space if attached to a leading digit (e.g. "1½" -> "1 1/2")
  for (const [glyph, frac] of Object.entries(UNICODE_FRACTIONS)) {
    text = text.replace(new RegExp(`(\\d)${glyph}`, 'g'), `$1 ${frac}`)
    text = text.replace(new RegExp(glyph, 'g'), frac)
  }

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

function formatCleanDecimal(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (value === 0) return '0'
  if (Math.abs(value) >= 100) return String(Math.round(value))
  if (Math.abs(value) >= 10) return String(Number(value.toFixed(1)))
  if (Math.abs(value) >= 0.1) return String(Number(value.toFixed(2)))
  return String(Number(value.toFixed(3)))
}

export interface ConversionResultRow {
  key: string
  label: string
  formatted: string
  exactDecimal?: string
  isSource?: boolean
  isEstimated?: boolean
}

/**
 * Computes the single best human-friendly US kitchen measurement for a volume in US cups
 * (e.g. 0.003 cups -> "⅛ tsp", 0.125 cups -> "2 tbsp", 0.5 cups -> "½ cup").
 */
export function formatBestUsKitchenVolume(cups: number): string {
  if (!Number.isFinite(cups) || cups <= 0) return ''
  if (cups >= 16 - 0.05) {
    const gal = cups / 16
    return `${formatKitchenNumber(gal)} ${pluralizeUnit('gallon', gal)}`
  }
  if (cups >= 0.25 - 0.01) {
    return `${formatKitchenNumber(cups)} ${pluralizeUnit('cup', cups)}`
  }
  const tbsp = cups * 16
  if (tbsp >= 1 - 0.04) {
    return `${formatKitchenNumber(tbsp)} tbsp`
  }
  const tsp = cups * 48
  if (tsp < 0.08) {
    return '1 pinch'
  }
  return `${formatKitchenNumber(tsp)} tsp`
}

export function convertVolume(
  amount: number,
  fromUnit: VolumeUnitKey,
  ingredient?: PantryIngredientOption | null,
): {
  bestKitchenFit: string
  rows: ConversionResultRow[]
  weightRows: ConversionResultRow[]
} {
  const def = VOLUME_UNITS.find((u) => u.key === fromUnit) ?? VOLUME_UNITS[3]
  const cups = amount * def.toBase

  const formatUnitValue = (unit: UnitDef<VolumeUnitKey>): ConversionResultRow => {
    const val = cups / unit.toBase
    let numStr: string
    if (unit.key === 'ml') {
      numStr = val < 10 ? String(Number(val.toFixed(1))) : String(Math.round(val))
    } else if (unit.key === 'l') {
      numStr = formatCleanDecimal(val)
    } else if (val >= 0.08 && val < 20) {
      numStr = formatKitchenNumber(val)
    } else {
      numStr = formatCleanDecimal(val)
    }
    const unitLabel = pluralizeUnit(unit.shortLabel, val)
    const exactDec = formatCleanDecimal(val)
    return {
      key: unit.key,
      label: unit.label,
      formatted: `${numStr} ${unitLabel}`,
      exactDecimal:
        !unit.isMetric && exactDec !== numStr && val > 0 ? `${exactDec} ${unitLabel}` : undefined,
      isSource: unit.key === fromUnit,
    }
  }

  // Always show the core everyday units; include pint/quart/L/stick when relevant or selected
  const displayKeys: VolumeUnitKey[] = ['tsp', 'tbsp', 'fl_oz', 'cup', 'ml']
  if (cups >= 2 || fromUnit === 'l' || fromUnit === 'quart' || fromUnit === 'pint') {
    displayKeys.push('l')
  }
  if (cups >= 1.5 || fromUnit === 'pint') {
    displayKeys.push('pint')
  }
  if (cups >= 2 || fromUnit === 'quart') {
    displayKeys.push('quart')
  }
  if (fromUnit === 'stick' || ingredient?.id === 'butter') {
    displayKeys.push('stick')
  }

  const rows = displayKeys
    .map((k) => VOLUME_UNITS.find((u) => u.key === k)!)
    .map(formatUnitValue)

  const weightRows: ConversionResultRow[] = []
  const effectiveIngredient =
    ingredient ?? (fromUnit === 'stick' ? CONVERTER_INGREDIENTS.find((i) => i.id === 'butter') : null)
  if (effectiveIngredient) {
    const grams = cups * effectiveIngredient.gramsPerCup
    const oz = grams / GRAMS_PER_OZ
    const lb = grams / GRAMS_PER_LB
    weightRows.push(
      {
        key: 'g',
        label: 'Grams',
        formatted: `~${grams < 10 ? Number(grams.toFixed(1)) : Math.round(grams)} g`,
        isEstimated: true,
      },
      {
        key: 'oz',
        label: 'Ounces',
        formatted: `~${formatCleanDecimal(oz)} oz`,
        isEstimated: true,
      },
    )
    if (lb >= 0.25) {
      weightRows.push({
        key: 'lb',
        label: 'Pounds',
        formatted: `~${formatCleanDecimal(lb)} lb`,
        isEstimated: true,
      })
    }
  }

  return {
    bestKitchenFit: formatBestUsKitchenVolume(cups),
    rows,
    weightRows,
  }
}

export function convertWeight(
  amount: number,
  fromUnit: WeightUnitKey,
  ingredient?: PantryIngredientOption | null,
): {
  rows: ConversionResultRow[]
  volumeRows: ConversionResultRow[]
  bestVolumeFit: string | null
} {
  const def = WEIGHT_UNITS.find((u) => u.key === fromUnit) ?? WEIGHT_UNITS[0]
  const grams = amount * def.toBase

  const rows: ConversionResultRow[] = WEIGHT_UNITS.map((unit) => {
    const val = grams / unit.toBase
    const numStr =
      unit.key === 'g'
        ? val < 10
          ? String(Number(val.toFixed(1)))
          : String(Math.round(val))
        : formatCleanDecimal(val)
    return {
      key: unit.key,
      label: unit.label,
      formatted: `${numStr} ${unit.shortLabel}`,
      isSource: unit.key === fromUnit,
    }
  })

  const volumeRows: ConversionResultRow[] = []
  let bestVolumeFit: string | null = null

  if (ingredient) {
    const cups = grams / ingredient.gramsPerCup
    bestVolumeFit = formatBestUsKitchenVolume(cups)
    const tbsp = cups * 16
    const tsp = cups * 48
    const ml = cups * ML_PER_CUP

    volumeRows.push(
      {
        key: 'cup',
        label: 'Cups',
        formatted: `~${cups >= 0.08 ? formatKitchenNumber(cups) : formatCleanDecimal(cups)} ${pluralizeUnit('cup', cups)}`,
        isEstimated: true,
      },
      {
        key: 'tbsp',
        label: 'Tablespoons',
        formatted: `~${tbsp >= 0.08 ? formatKitchenNumber(tbsp) : formatCleanDecimal(tbsp)} tbsp`,
        isEstimated: true,
      },
      {
        key: 'tsp',
        label: 'Teaspoons',
        formatted: `~${tsp >= 0.08 ? formatKitchenNumber(tsp) : formatCleanDecimal(tsp)} tsp`,
        isEstimated: true,
      },
      {
        key: 'ml',
        label: 'Milliliters',
        formatted: `~${ml < 10 ? Number(ml.toFixed(1)) : Math.round(ml)} mL`,
        isEstimated: true,
      },
    )
    if (ingredient.id === 'butter') {
      const sticks = cups * 2
      volumeRows.push({
        key: 'stick',
        label: 'Butter sticks',
        formatted: `~${sticks >= 0.08 ? formatKitchenNumber(sticks) : formatCleanDecimal(sticks)} ${pluralizeUnit('stick', sticks)}`,
        isEstimated: true,
      })
    }
  }

  return { rows, volumeRows, bestVolumeFit }
}

export function convertTemperature(
  value: number,
  from: TempUnitKey,
): {
  fahrenheit: number
  celsius: number
  convectionF: number
  convectionC: number
} {
  const fahrenheit = from === 'F' ? value : (value * 9) / 5 + 32
  const celsius = from === 'C' ? value : ((value - 32) * 5) / 9
  return {
    fahrenheit: Math.round(fahrenheit),
    celsius: Math.round(celsius),
    convectionF: Math.round(fahrenheit - 25),
    convectionC: Math.round(celsius - 15),
  }
}

export type AnyConversionUnitKey = VolumeUnitKey | WeightUnitKey | TempUnitKey

export interface ToolConversionResult {
  kind: 'volume' | 'weight' | 'temperature'
  input: string
  bestKitchenFit?: string | null
  equivalents: Array<{ label: string; formatted: string }>
  crossUnitEquivalents?: Array<{ label: string; formatted: string }>
  densityUsed?: { ingredient: string; gramsPerCup: number } | null
  densityNotFound?: boolean
  temperature?: {
    fahrenheit: number
    celsius: number
    convectionF: number
    convectionC: number
  }
}

const VOLUME_UNIT_SET = new Set<string>(VOLUME_UNITS.map((u) => u.key))
const WEIGHT_UNIT_SET = new Set<string>(WEIGHT_UNITS.map((u) => u.key))

export function convertKitchenMeasurement(input: {
  amount: number
  fromUnit: AnyConversionUnitKey
  ingredient?: string | null
}): ToolConversionResult {
  const cleanIngredient = input.ingredient?.trim() || null

  if (input.fromUnit === 'F' || input.fromUnit === 'C') {
    const temp = convertTemperature(input.amount, input.fromUnit)
    return {
      kind: 'temperature',
      input: `${input.amount}°${input.fromUnit}`,
      equivalents: [
        { label: 'Fahrenheit', formatted: `${temp.fahrenheit}°F` },
        { label: 'Celsius', formatted: `${temp.celsius}°C` },
        { label: 'Convection (°F)', formatted: `${temp.convectionF}°F` },
        { label: 'Convection (°C)', formatted: `${temp.convectionC}°C` },
      ],
      temperature: temp,
    }
  }

  let ingredientOption: PantryIngredientOption | null = null
  let densityNotFound = false
  if (cleanIngredient) {
    const gramsPerCup = lookupGramsPerCup(cleanIngredient)
    if (gramsPerCup != null) {
      ingredientOption = {
        id: cleanIngredient.toLowerCase(),
        label: cleanIngredient,
        gramsPerCup,
      }
    } else {
      densityNotFound = true
    }
  }

  if (VOLUME_UNIT_SET.has(input.fromUnit)) {
    const volUnit = input.fromUnit as VolumeUnitKey
    const res = convertVolume(input.amount, volUnit, ingredientOption)
    const unitDef = VOLUME_UNITS.find((u) => u.key === volUnit)
    return {
      kind: 'volume',
      input: `${formatCleanDecimal(input.amount)} ${unitDef?.shortLabel ?? volUnit}${cleanIngredient ? ` ${cleanIngredient}` : ''}`,
      bestKitchenFit: res.bestKitchenFit,
      equivalents: res.rows.map((r) => ({ label: r.label, formatted: r.formatted })),
      crossUnitEquivalents:
        res.weightRows.length > 0
          ? res.weightRows.map((r) => ({ label: r.label, formatted: r.formatted }))
          : undefined,
      densityUsed: ingredientOption
        ? { ingredient: ingredientOption.label, gramsPerCup: ingredientOption.gramsPerCup }
        : null,
      densityNotFound: densityNotFound || undefined,
    }
  }

  const wtUnit = (WEIGHT_UNIT_SET.has(input.fromUnit) ? input.fromUnit : 'g') as WeightUnitKey
  const res = convertWeight(input.amount, wtUnit, ingredientOption)
  const unitDef = WEIGHT_UNITS.find((u) => u.key === wtUnit)
  return {
    kind: 'weight',
    input: `${formatCleanDecimal(input.amount)} ${unitDef?.shortLabel ?? wtUnit}${cleanIngredient ? ` ${cleanIngredient}` : ''}`,
    bestKitchenFit: res.bestVolumeFit,
    equivalents: res.rows.map((r) => ({ label: r.label, formatted: r.formatted })),
    crossUnitEquivalents:
      res.volumeRows.length > 0
        ? res.volumeRows.map((r) => ({ label: r.label, formatted: r.formatted }))
        : undefined,
    densityUsed: ingredientOption
      ? { ingredient: ingredientOption.label, gramsPerCup: ingredientOption.gramsPerCup }
      : null,
    densityNotFound: densityNotFound || undefined,
  }
}
