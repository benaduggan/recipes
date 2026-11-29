import type { Ingredient, MeasureMode, RecipeType } from './types'
import {
  formatKitchenNumber,
  formatScaledQuantity,
  pluralizeCountIngredientName,
  pluralizeUnit,
} from './scaling'

/**
 * Grams per 1 US cup (236.588 mL) for ~85+ common pantry staples.
 * Ordered with more specific terms checked before general ones.
 */
export interface DensityEntry {
  gramsPerCup: number
  keywords: string[]
}

export const PANTRY_DENSITY_TABLE: DensityEntry[] = [
  // Flours, meals & starches
  { gramsPerCup: 127, keywords: ['bread flour'] },
  { gramsPerCup: 114, keywords: ['cake flour'] },
  { gramsPerCup: 106, keywords: ['pastry flour'] },
  { gramsPerCup: 128, keywords: ['whole wheat flour', 'whole-wheat flour'] },
  { gramsPerCup: 96, keywords: ['almond flour', 'almond meal'] },
  { gramsPerCup: 112, keywords: ['coconut flour'] },
  { gramsPerCup: 120, keywords: ['self-rising flour', 'self rising flour'] },
  { gramsPerCup: 102, keywords: ['rye flour'] },
  { gramsPerCup: 92, keywords: ['oat flour'] },
  { gramsPerCup: 120, keywords: ['all-purpose flour', 'all purpose flour', 'ap flour', 'flour'] },
  { gramsPerCup: 128, keywords: ['cornstarch', 'corn starch'] },
  { gramsPerCup: 120, keywords: ['tapioca starch', 'tapioca flour'] },
  { gramsPerCup: 160, keywords: ['potato starch'] },
  { gramsPerCup: 128, keywords: ['arrowroot'] },
  { gramsPerCup: 140, keywords: ['jiffy', 'corn muffin mix', 'cornbread mix'] },
  { gramsPerCup: 156, keywords: ['cornmeal', 'corn meal', 'polenta'] },
  { gramsPerCup: 114, keywords: ['masa harina'] },
  { gramsPerCup: 167, keywords: ['semolina'] },

  // Sugars & sweeteners
  { gramsPerCup: 115, keywords: ['powdered sugar', 'confectioners sugar', "confectioners' sugar", 'icing sugar'] },
  { gramsPerCup: 213, keywords: ['brown sugar', 'light brown sugar', 'dark brown sugar', 'muscovado'] },
  { gramsPerCup: 200, keywords: ['turbinado', 'demerara', 'raw sugar'] },
  { gramsPerCup: 200, keywords: ['granulated sugar', 'white sugar', 'cane sugar', 'caster sugar', 'sugar'] },
  { gramsPerCup: 340, keywords: ['honey'] },
  { gramsPerCup: 312, keywords: ['maple syrup'] },
  { gramsPerCup: 312, keywords: ['rich simple syrup'] },
  { gramsPerCup: 295, keywords: ['simple syrup'] },
  { gramsPerCup: 300, keywords: ['grenadine', 'orgeat'] },
  { gramsPerCup: 340, keywords: ['molasses'] },
  { gramsPerCup: 312, keywords: ['corn syrup', 'golden syrup'] },
  { gramsPerCup: 336, keywords: ['agave'] },

  // Dairy & fats
  { gramsPerCup: 227, keywords: ['butter', 'unsalted butter', 'salted butter', 'margarine'] },
  { gramsPerCup: 230, keywords: ['sour cream', 'creme fraiche', 'crème fraîche'] },
  { gramsPerCup: 238, keywords: ['heavy cream', 'whipping cream', 'heavy whipping cream'] },
  { gramsPerCup: 242, keywords: ['half-and-half', 'half and half'] },
  { gramsPerCup: 306, keywords: ['sweetened condensed milk', 'condensed milk'] },
  { gramsPerCup: 252, keywords: ['evaporated milk'] },
  { gramsPerCup: 240, keywords: ['coconut milk', 'coconut cream'] },
  { gramsPerCup: 245, keywords: ['buttermilk', 'whole milk', 'skim milk', 'almond milk', 'oat milk', 'milk'] },
  { gramsPerCup: 227, keywords: ['cream cheese', 'mascarpone'] },
  { gramsPerCup: 245, keywords: ['greek yogurt', 'plain yogurt', 'yogurt'] },
  { gramsPerCup: 246, keywords: ['ricotta'] },
  { gramsPerCup: 225, keywords: ['cottage cheese'] },
  { gramsPerCup: 100, keywords: ['parmesan', 'parmigiano', 'pecorino'] },
  { gramsPerCup: 113, keywords: ['cheddar', 'mozzarella', 'monterey jack', 'gruyere', 'colby', 'swiss cheese', 'shredded cheese', 'grated cheese', 'cheese'] },
  { gramsPerCup: 218, keywords: ['coconut oil'] },
  { gramsPerCup: 216, keywords: ['olive oil', 'vegetable oil', 'canola oil', 'avocado oil', 'neutral oil', 'sesame oil', 'peanut oil', 'oil'] },
  { gramsPerCup: 191, keywords: ['shortening', 'lard', 'crisco'] },
  { gramsPerCup: 220, keywords: ['mayonnaise', 'mayo'] },

  // Grains, oats, baking & dry goods
  { gramsPerCup: 160, keywords: ['steel-cut oats', 'steel cut oats'] },
  { gramsPerCup: 80, keywords: ['quick oats', 'instant oats'] },
  { gramsPerCup: 90, keywords: ['rolled oats', 'old-fashioned oats', 'old fashioned oats', 'oats'] },
  { gramsPerCup: 190, keywords: ['brown rice'] },
  { gramsPerCup: 185, keywords: ['white rice', 'jasmine rice', 'basmati rice', 'arborio rice', 'rice'] },
  { gramsPerCup: 170, keywords: ['quinoa'] },
  { gramsPerCup: 175, keywords: ['couscous', 'farro', 'barley'] },
  { gramsPerCup: 60, keywords: ['panko'] },
  { gramsPerCup: 108, keywords: ['breadcrumbs', 'bread crumbs'] },
  { gramsPerCup: 85, keywords: ['cocoa powder', 'dutch-process cocoa', 'unsweetened cocoa'] },
  { gramsPerCup: 170, keywords: ['chocolate chips', 'chocolate chunks'] },
  { gramsPerCup: 85, keywords: ['shredded coconut', 'flaked coconut'] },
  { gramsPerCup: 258, keywords: ['peanut butter', 'almond butter', 'cashew butter', 'tahini', 'nutella'] },
  { gramsPerCup: 120, keywords: ['walnuts', 'pecans'] },
  { gramsPerCup: 142, keywords: ['almonds', 'cashews', 'peanuts', 'pistachios', 'hazelnuts', 'macadamia', 'pine nuts'] },
  { gramsPerCup: 145, keywords: ['raisins', 'dried cranberries', 'craisins', 'dried cherries'] },

  // Leaveners, salts & spices
  { gramsPerCup: 192, keywords: ['baking powder'] },
  { gramsPerCup: 220, keywords: ['baking soda', 'bicarbonate of soda'] },
  { gramsPerCup: 144, keywords: ['kosher salt', 'flaky sea salt'] },
  { gramsPerCup: 270, keywords: ['sea salt'] },
  { gramsPerCup: 288, keywords: ['table salt', 'fine salt', 'salt'] },
  { gramsPerCup: 144, keywords: ['active dry yeast', 'instant yeast', 'yeast'] },
  { gramsPerCup: 208, keywords: ['vanilla extract', 'almond extract', 'vanilla'] },
  { gramsPerCup: 125, keywords: ['cinnamon', 'nutmeg', 'cumin', 'paprika', 'chili powder', 'turmeric', 'ginger powder', 'garlic powder', 'onion powder', 'curry powder'] },

  // Liquids, sauces & produce
  { gramsPerCup: 237, keywords: ['water', 'boiling water', 'warm water', 'cold water'] },
  { gramsPerCup: 240, keywords: ['chicken broth', 'beef broth', 'vegetable broth', 'chicken stock', 'beef stock', 'broth', 'stock'] },
  { gramsPerCup: 255, keywords: ['soy sauce', 'tamari'] },
  { gramsPerCup: 240, keywords: ['apple cider vinegar', 'rice vinegar', 'balsamic vinegar', 'white vinegar', 'red wine vinegar', 'vinegar'] },
  { gramsPerCup: 244, keywords: ['lemon juice', 'lime juice', 'orange juice', 'grapefruit juice'] },
  { gramsPerCup: 248, keywords: ['pomegranate juice', 'cranberry juice', 'pineapple juice', 'apple juice', 'apple cider'] },
  { gramsPerCup: 222, keywords: ['bourbon', 'rye whiskey', 'irish whiskey', 'whiskey', 'whisky', 'scotch', 'vodka', 'gin', 'rum', 'tequila', 'mezcal', 'brandy', 'cognac'] },
  { gramsPerCup: 246, keywords: ['triple sec', 'cointreau', 'grand marnier', 'curacao', 'curaçao', 'amaretto', 'kahlua', 'kahlúa', 'chartreuse', 'aperol', 'campari', 'vermouth', 'liqueur'] },
  { gramsPerCup: 237, keywords: ['ginger beer', 'ginger ale', 'tonic water', 'club soda', 'soda water', 'seltzer', 'cola', 'coconut water', 'aquafaba'] },
  { gramsPerCup: 262, keywords: ['tomato paste'] },
  { gramsPerCup: 245, keywords: ['tomato sauce', 'crushed tomatoes', 'marinara', 'passata'] },
  { gramsPerCup: 250, keywords: ['salsa', 'enchilada sauce', 'bbq sauce', 'barbecue sauce'] },
  { gramsPerCup: 255, keywords: ['ketchup', 'worcestershire'] },
  { gramsPerCup: 250, keywords: ['dijon mustard', 'yellow mustard', 'mustard'] },
  { gramsPerCup: 237, keywords: ['white wine', 'red wine', 'marsala', 'sherry', 'beer', 'coffee', 'espresso'] },
  { gramsPerCup: 255, keywords: ['applesauce', 'apple sauce'] },
  { gramsPerCup: 245, keywords: ['pumpkin puree', 'pumpkin purée'] },
  { gramsPerCup: 225, keywords: ['mashed banana'] },
  { gramsPerCup: 165, keywords: ['corn kernels', 'sweet corn', 'frozen corn', 'creamed corn'] },
  { gramsPerCup: 145, keywords: ['peas', 'frozen peas', 'edamame'] },
  { gramsPerCup: 172, keywords: ['black beans', 'pinto beans', 'kidney beans', 'chickpeas', 'garbanzo', 'white beans', 'lentils'] },
  { gramsPerCup: 160, keywords: ['chopped onion', 'diced onion', 'onion'] },
  { gramsPerCup: 120, keywords: ['chopped celery', 'celery'] },
  { gramsPerCup: 128, keywords: ['chopped carrot', 'shredded carrot', 'carrots'] },
  { gramsPerCup: 150, keywords: ['blueberries', 'raspberries', 'blackberries', 'strawberries', 'chopped apples'] },
  { gramsPerCup: 30, keywords: ['baby spinach', 'spinach', 'arugula'] },
  { gramsPerCup: 25, keywords: ['parsley', 'cilantro', 'basil', 'fresh herbs', 'dill', 'mint', 'chives'] },
]

/**
 * Volume units expressed in US cups.
 */
const VOLUME_UNIT_TO_CUPS: Record<string, number> = {
  cup: 1,
  cups: 1,
  c: 1,
  tbsp: 1 / 16,
  tbs: 1 / 16,
  tablespoon: 1 / 16,
  tablespoons: 1 / 16,
  tsp: 1 / 48,
  teaspoon: 1 / 48,
  teaspoons: 1 / 48,
  'fl oz': 1 / 8,
  floz: 1 / 8,
  'fluid ounce': 1 / 8,
  'fluid ounces': 1 / 8,
  jigger: 1.5 / 8,
  jiggers: 1.5 / 8,
  barspoon: 1 / 48,
  barspoons: 1 / 48,
  pint: 2,
  pints: 2,
  pt: 2,
  quart: 4,
  quarts: 4,
  qt: 4,
  gallon: 16,
  gallons: 16,
  gal: 16,
  ml: 1 / 236.588,
  milliliter: 1 / 236.588,
  milliliters: 1 / 236.588,
  l: 1000 / 236.588,
  liter: 1000 / 236.588,
  liters: 1000 / 236.588,
  stick: 0.5,
  sticks: 0.5,
}

/**
 * Direct mass units expressed in grams.
 */
const MASS_UNIT_TO_GRAMS: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  oz: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
}

export const GRAMS_PER_OUNCE = 28.3495
export const GRAMS_PER_LB = 453.592
export const ML_PER_CUP = 236.588

const US_VOLUME_LADDER_CUPS: Record<string, number> = {
  tsp: 1 / 48,
  teaspoon: 1 / 48,
  teaspoons: 1 / 48,
  tbsp: 1 / 16,
  tbs: 1 / 16,
  tablespoon: 1 / 16,
  tablespoons: 1 / 16,
  cup: 1,
  cups: 1,
  c: 1,
  pt: 2,
  pint: 2,
  pints: 2,
  qt: 4,
  quart: 4,
  quarts: 4,
  gal: 16,
  gallon: 16,
  gallons: 16,
}

type CanonicalUnit =
  | 'pinch'
  | 'tsp'
  | 'tbsp'
  | 'cup'
  | 'quart'
  | 'gallon'
  | 'mL'
  | 'L'
  | 'oz'
  | 'lb'
  | 'g'

interface SteppedQuantity {
  value: number
  unit: CanonicalUnit | null // null = keep original unit
  isMetric?: boolean
}

const STANDARD_CUP_FRACTIONS = [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1]

function isCleanStandardCup(cups: number, tolerance = 0.015): boolean {
  const frac = cups - Math.floor(cups)
  return STANDARD_CUP_FRACTIONS.some((target) => Math.abs(frac - target) <= tolerance)
}

function isCleanHalfStep(value: number, tolerance = 0.05): boolean {
  const nearestHalf = Math.round(value * 2) / 2
  return Math.abs(value - nearestHalf) <= tolerance
}

function isCleanQuarterStep(value: number, tolerance = 0.02): boolean {
  const nearestQuarter = Math.round(value * 4) / 4
  return Math.abs(value - nearestQuarter) <= tolerance
}

function stepDownFromCups(cups: number): SteppedQuantity {
  if (cups >= 1 - 0.015) {
    return { value: cups, unit: 'cup' }
  }
  if (cups >= 0.25 - 0.01) {
    return { value: cups, unit: 'cup' }
  }
  const tbsp = cups * 16
  if (tbsp >= 1 - 0.04) {
    return { value: tbsp, unit: 'tbsp' }
  }
  const tsp = cups * 48
  if (tsp < 0.08) {
    return { value: 1, unit: 'pinch' }
  }
  return { value: tsp, unit: 'tsp' }
}

function resolveSteppedSingle(
  scaledValue: number,
  unitLower: string,
  name: string,
  isScaled: boolean,
  treatOzAsFluid: boolean,
): SteppedQuantity {
  // 1. Butter / margarine sticks: only step down if smaller than ¼ stick (< 2 tbsp)
  if (
    (unitLower === 'stick' || unitLower === 'sticks') &&
    /butter|margarine/i.test(name)
  ) {
    if (scaledValue < 0.25 - 0.01) {
      return stepDownFromCups(scaledValue * 0.5)
    }
    return { value: scaledValue, unit: null }
  }

  // 2. US kitchen volume ladder (tsp <-> tbsp <-> cup <-> qt <-> gal)
  const cupsPerUnit = US_VOLUME_LADDER_CUPS[unitLower]
  if (cupsPerUnit != null) {
    const cups = scaledValue * cupsPerUnit

    // Gallons
    if (unitLower === 'gal' || unitLower === 'gallon' || unitLower === 'gallons') {
      if (scaledValue < 0.5 - 0.01) {
        if (cups >= 2 - 0.02) return { value: cups / 4, unit: 'quart' }
        return stepDownFromCups(cups)
      }
      return { value: scaledValue, unit: null }
    }

    // Quarts
    if (unitLower === 'qt' || unitLower === 'quart' || unitLower === 'quarts') {
      if (scaledValue < 0.5 - 0.01) {
        return stepDownFromCups(cups)
      }
      if (isScaled && cups >= 16 - 0.05 && isCleanHalfStep(cups / 16)) {
        return { value: cups / 16, unit: 'gallon' }
      }
      return { value: scaledValue, unit: null }
    }

    // Pints
    if (unitLower === 'pt' || unitLower === 'pint' || unitLower === 'pints') {
      if (scaledValue < 0.5 - 0.01) {
        return stepDownFromCups(cups)
      }
      return { value: scaledValue, unit: null }
    }

    // Cups
    if (unitLower === 'cup' || unitLower === 'cups' || unitLower === 'c') {
      // Always step down genuinely tiny/unmeasurable cup amounts (e.g. 0.003 cups -> ⅛ tsp),
      // and step down < ¼ cup whenever scaled (e.g. 0.5× of ¼ cup -> 2 tbsp).
      if (cups < 0.12 || (isScaled && cups < 0.25 - 0.01)) {
        return stepDownFromCups(cups)
      }
      if (isScaled && cups >= 16 - 0.05 && isCleanHalfStep(cups / 16)) {
        return { value: cups / 16, unit: 'gallon' }
      }
      return { value: scaledValue, unit: null }
    }

    // Tablespoons
    if (
      unitLower === 'tbsp' ||
      unitLower === 'tbs' ||
      unitLower === 'tablespoon' ||
      unitLower === 'tablespoons'
    ) {
      if (scaledValue < 0.46 || (isScaled && scaledValue < 1 - 0.04)) {
        const tsp = scaledValue * 3
        if (tsp < 0.08) return { value: 1, unit: 'pinch' }
        return { value: tsp, unit: 'tsp' }
      }
      if (isScaled || scaledValue >= 16) {
        if (cups >= 1 - 0.015) {
          return { value: cups, unit: 'cup' }
        }
        if (cups >= 0.25 - 0.015 && isCleanStandardCup(cups)) {
          return { value: cups, unit: 'cup' }
        }
      }
      return { value: scaledValue, unit: null }
    }

    // Teaspoons
    if (unitLower === 'tsp' || unitLower === 'teaspoon' || unitLower === 'teaspoons') {
      if (scaledValue < 0.08) {
        return { value: 1, unit: 'pinch' }
      }
      if (isScaled || scaledValue >= 12) {
        if (cups >= 1 - 0.015) {
          return { value: cups, unit: 'cup' }
        }
        if (cups >= 0.25 - 0.015 && isCleanStandardCup(cups)) {
          return { value: cups, unit: 'cup' }
        }
        const tbsp = scaledValue / 3
        if (scaledValue >= 3 - 0.06 && isCleanHalfStep(tbsp, 0.05)) {
          return { value: tbsp, unit: 'tbsp' }
        }
        if (scaledValue >= 12) {
          return { value: tbsp, unit: 'tbsp' }
        }
      }
      return { value: scaledValue, unit: null }
    }
  }

  // 3. Metric volume (mL <-> L)
  if (unitLower === 'l' || unitLower === 'liter' || unitLower === 'liters') {
    if (scaledValue < 0.5 - 0.01) {
      return { value: scaledValue * 1000, unit: 'mL', isMetric: true }
    }
    return { value: scaledValue, unit: null }
  }
  if (unitLower === 'ml' || unitLower === 'milliliter' || unitLower === 'milliliters') {
    if (isScaled && scaledValue >= 1000 - 1 && isCleanQuarterStep(scaledValue / 1000, 0.01)) {
      return { value: scaledValue / 1000, unit: 'L', isMetric: true }
    }
    return { value: scaledValue, unit: null }
  }

  // 4. US mass (oz <-> lb) — never touch fluid oz on drinks
  if (!treatOzAsFluid) {
    if (unitLower === 'lb' || unitLower === 'lbs' || unitLower === 'pound' || unitLower === 'pounds') {
      if (scaledValue < 0.25 - 0.01) {
        return { value: scaledValue * 16, unit: 'oz' }
      }
      return { value: scaledValue, unit: null }
    }
    if (unitLower === 'oz' || unitLower === 'ounce' || unitLower === 'ounces') {
      if (isScaled && scaledValue >= 16 - 0.05 && isCleanQuarterStep(scaledValue / 16, 0.015)) {
        return { value: scaledValue / 16, unit: 'lb' }
      }
      return { value: scaledValue, unit: null }
    }
  }

  // 5. Metric mass (kg -> g when small; always keep g as g)
  if (unitLower === 'kg' || unitLower === 'kilogram' || unitLower === 'kilograms') {
    if (scaledValue < 0.5 - 0.01) {
      return { value: scaledValue * 1000, unit: 'g', isMetric: true }
    }
    return { value: scaledValue, unit: null }
  }

  return { value: scaledValue, unit: null }
}

function convertToCanonicalUnit(
  scaledValue: number,
  sourceUnitLower: string,
  targetUnit: CanonicalUnit,
): number | null {
  if (targetUnit === 'pinch') return 1

  // Volume conversions
  const sourceCups =
    sourceUnitLower === 'stick' || sourceUnitLower === 'sticks'
      ? 0.5
      : US_VOLUME_LADDER_CUPS[sourceUnitLower]
  if (sourceCups != null) {
    const cups = scaledValue * sourceCups
    if (targetUnit === 'tsp') return cups * 48
    if (targetUnit === 'tbsp') return cups * 16
    if (targetUnit === 'cup') return cups
    if (targetUnit === 'quart') return cups / 4
    if (targetUnit === 'gallon') return cups / 16
  }

  // Metric volume
  if (targetUnit === 'mL' && (sourceUnitLower === 'l' || sourceUnitLower === 'liter' || sourceUnitLower === 'liters')) {
    return scaledValue * 1000
  }
  if (targetUnit === 'L' && (sourceUnitLower === 'ml' || sourceUnitLower === 'milliliter' || sourceUnitLower === 'milliliters')) {
    return scaledValue / 1000
  }

  // US mass
  if (targetUnit === 'oz' && (sourceUnitLower === 'lb' || sourceUnitLower === 'lbs' || sourceUnitLower === 'pound' || sourceUnitLower === 'pounds')) {
    return scaledValue * 16
  }
  if (targetUnit === 'lb' && (sourceUnitLower === 'oz' || sourceUnitLower === 'ounce' || sourceUnitLower === 'ounces')) {
    return scaledValue / 16
  }

  // Metric mass
  if (targetUnit === 'g' && (sourceUnitLower === 'kg' || sourceUnitLower === 'kilogram' || sourceUnitLower === 'kilograms')) {
    return scaledValue * 1000
  }

  return null
}

function formatSteppedNumeric(value: number, unit: CanonicalUnit): string {
  if (unit === 'pinch') return '1'
  if (unit === 'mL') {
    return value < 10 ? String(Math.round(value * 2) / 2) : String(Math.round(value))
  }
  if (unit === 'g') {
    return value < 10 ? String(Math.round(value * 10) / 10) : String(Math.round(value))
  }
  if (unit === 'L') {
    return String(Number(value.toFixed(2)))
  }
  if (unit === 'oz') {
    return value < 10 ? String(Number(value.toFixed(1))) : String(Math.round(value * 2) / 2)
  }
  return formatKitchenNumber(value)
}

function formatSteppedPair(value: number, unit: CanonicalUnit): string {
  const numStr = formatSteppedNumeric(value, unit)
  const unitStr = pluralizeUnit(unit, value)
  return `${numStr} ${unitStr}`
}

/**
 * Formats a scaled volume/default ingredient, automatically stepping units up or down
 * within the same measurement family when scaling produces impractically small or tedious values
 * (e.g. `0.003 cups` -> `⅛ tsp`, `0.5×` of `¼ cup` -> `2 tbsp`, `2×` of `2 tbsp` -> `¼ cup`).
 */
export function formatSmartVolumeAmount(
  quantity: number,
  quantityMax: number | null | undefined,
  unit: string,
  name: string,
  multiplier: number,
  options?: { treatOzAsFluid?: boolean },
): { amountText: string; unitStepped: boolean } {
  const trimmedUnit = unit.trim()
  const unitLower = trimmedUnit.toLowerCase()
  const isScaled = Math.abs(multiplier - 1) > 0.001
  const treatOzAsFluid = Boolean(options?.treatOzAsFluid)

  const minScaled = quantity * multiplier
  const minStepped = resolveSteppedSingle(minScaled, unitLower, name, isScaled, treatOzAsFluid)

  const hasRange = quantityMax != null && quantityMax > quantity
  if (!hasRange) {
    if (minStepped.unit) {
      return {
        amountText: formatSteppedPair(minStepped.value, minStepped.unit),
        unitStepped: true,
      }
    }
    const qtyText = formatScaledQuantity(quantity, null, multiplier)
    const unitText = pluralizeUnit(trimmedUnit, minScaled)
    return {
      amountText: [qtyText, unitText].filter(Boolean).join(' '),
      unitStepped: false,
    }
  }

  const maxScaled = quantityMax * multiplier
  const maxStepped = resolveSteppedSingle(maxScaled, unitLower, name, isScaled, treatOzAsFluid)

  // Neither endpoint stepped -> preserve original unit formatting
  if (!minStepped.unit && !maxStepped.unit) {
    const qtyText = formatScaledQuantity(quantity, quantityMax, multiplier)
    const unitText = pluralizeUnit(trimmedUnit, maxScaled)
    return {
      amountText: [qtyText, unitText].filter(Boolean).join(' '),
      unitStepped: false,
    }
  }

  // Both endpoints stepped to the exact same canonical unit
  if (minStepped.unit && minStepped.unit === maxStepped.unit) {
    if (minStepped.unit === 'pinch') {
      return { amountText: '1 pinch', unitStepped: true }
    }
    const minStr = formatSteppedNumeric(minStepped.value, minStepped.unit)
    const maxStr = formatSteppedNumeric(maxStepped.value, maxStepped.unit)
    const unitStr = pluralizeUnit(minStepped.unit, maxStepped.value)
    const rangeStr = minStr === maxStr ? minStr : `${minStr}–${maxStr}`
    return { amountText: `${rangeStr} ${unitStr}`, unitStepped: true }
  }

  // Only min stepped down (e.g. ¼–½ cup at 0.5× -> min=2 tbsp, max=¼ cup):
  // If max fits reasonably in min's stepped unit (e.g. 2–4 tbsp), keep the pair unified!
  if (minStepped.unit && minStepped.unit !== 'pinch') {
    const maxInMinUnit = convertToCanonicalUnit(maxScaled, unitLower, minStepped.unit)
    const unifiedCeiling =
      minStepped.unit === 'tbsp' || minStepped.unit === 'tsp' ? 12 : Infinity
    if (maxInMinUnit != null && maxInMinUnit <= unifiedCeiling) {
      const minStr = formatSteppedNumeric(minStepped.value, minStepped.unit)
      const maxStr = formatSteppedNumeric(maxInMinUnit, minStepped.unit)
      const unitStr = pluralizeUnit(minStepped.unit, maxInMinUnit)
      const rangeStr = minStr === maxStr ? minStr : `${minStr}–${maxStr}`
      return { amountText: `${rangeStr} ${unitStr}`, unitStepped: true }
    }
  }

  // Otherwise format each side cleanly (rare wide-spanning range)
  const leftText = minStepped.unit
    ? formatSteppedPair(minStepped.value, minStepped.unit)
    : `${formatScaledQuantity(quantity, null, multiplier)} ${pluralizeUnit(trimmedUnit, minScaled)}`
  const rightText = maxStepped.unit
    ? formatSteppedPair(maxStepped.value, maxStepped.unit)
    : `${formatScaledQuantity(quantityMax, null, multiplier)} ${pluralizeUnit(trimmedUnit, maxScaled)}`

  return {
    amountText: leftText === rightText ? leftText : `${leftText}–${rightText}`,
    unitStepped: true,
  }
}

export interface FormatDisplayOptions {
  recipeType?: RecipeType
}

export interface VolumeResolution {
  cups: number
  cupsMax: number | null
}

/**
 * Resolves a convertible volume measurement to US cups.
 * When `treatOzAsFluid` is true (e.g. drink recipes), bare `oz` is treated as `fl oz`.
 */
export function resolveBaseVolumeCups(
  ingredient: {
    quantity: number | null
    quantityMax?: number | null
    unit: string | null
    name: string
  },
  options?: { treatOzAsFluid?: boolean },
): VolumeResolution | null {
  if (ingredient.quantity == null || ingredient.quantity <= 0 || !ingredient.unit) {
    return null
  }
  const unitLower = ingredient.unit.trim().toLowerCase()
  if ((unitLower === 'stick' || unitLower === 'sticks') && !/butter|margarine/i.test(ingredient.name)) {
    return null
  }

  let cupsPerUnit = VOLUME_UNIT_TO_CUPS[unitLower]
  if (
    cupsPerUnit == null &&
    options?.treatOzAsFluid &&
    (unitLower === 'oz' || unitLower === 'ounce' || unitLower === 'ounces')
  ) {
    cupsPerUnit = 1 / 8
  }

  if (cupsPerUnit == null) return null

  return {
    cups: ingredient.quantity * cupsPerUnit,
    cupsMax:
      ingredient.quantityMax != null && ingredient.quantityMax > ingredient.quantity
        ? ingredient.quantityMax * cupsPerUnit
        : null,
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface CompiledDensityMatcher {
  gramsPerCup: number
  keyword: string
  length: number
  pattern: RegExp
}

const COMPILED_DENSITY_MATCHERS: CompiledDensityMatcher[] = PANTRY_DENSITY_TABLE.flatMap(
  (entry) =>
    entry.keywords.map((kw) => ({
      gramsPerCup: entry.gramsPerCup,
      keyword: kw,
      length: kw.length,
      pattern: new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(kw)}(?:$|[^\\p{L}\\p{N}])`, 'u'),
    })),
).sort((a, b) => b.length - a.length)

export function lookupGramsPerCup(ingredientName: string): number | null {
  const lower = ingredientName.toLowerCase().trim()
  if (!lower) return null

  // Longest whole-word keyword match prevents short terms (e.g. "butter", "oil", "gin", "salt", "peas")
  // from shadowing longer or distinct ingredients ("buttermilk", "peanut butter", "boiling water",
  // "ginger beer", "unsalted chicken broth", "chickpeas").
  for (const matcher of COMPILED_DENSITY_MATCHERS) {
    if (lower === matcher.keyword || matcher.pattern.test(lower)) {
      return matcher.gramsPerCup
    }
  }
  return null
}

export interface WeightResolution {
  grams: number
  gramsMax: number | null
  isEstimated: boolean
}

/**
 * 3-tier weight resolution:
 * 1. Explicit `weightGrams` stored on the ingredient row.
 * 2. Direct mass unit (`g`, `kg`, `oz`, `lb`).
 * 3. Built-in pantry density table for volume units (`cup`, `tbsp`, `tsp`, `ml`, `stick`, etc.).
 * 4. Returns `null` for count-based / non-convertible items (graceful passthrough).
 */
export function resolveBaseWeightGrams(
  ingredient: {
    quantity: number | null
    quantityMax?: number | null
    unit: string | null
    weightGrams: number | null
    weightIsEstimated?: boolean
    name: string
  },
  options?: { treatOzAsFluid?: boolean },
): WeightResolution | null {
  // Tier 1: Explicit weightGrams on row
  if (ingredient.weightGrams != null && ingredient.weightGrams > 0) {
    let gramsMax: number | null = null
    if (
      ingredient.quantity != null &&
      ingredient.quantity > 0 &&
      ingredient.quantityMax != null &&
      ingredient.quantityMax > ingredient.quantity
    ) {
      gramsMax = (ingredient.weightGrams / ingredient.quantity) * ingredient.quantityMax
    }
    return {
      grams: ingredient.weightGrams,
      gramsMax,
      isEstimated: Boolean(ingredient.weightIsEstimated),
    }
  }

  if (ingredient.quantity == null || ingredient.quantity <= 0 || !ingredient.unit) {
    return null
  }

  const unitLower = ingredient.unit.trim().toLowerCase()

  // For drink recipes, treat bare "oz" as fluid ounce via density lookup rather than dry weight oz
  const isBareOz = unitLower === 'oz' || unitLower === 'ounce' || unitLower === 'ounces'
  if (!(options?.treatOzAsFluid && isBareOz)) {
    // Tier 2: Direct mass unit
    const massFactor = MASS_UNIT_TO_GRAMS[unitLower]
    if (massFactor != null) {
      return {
        grams: ingredient.quantity * massFactor,
        gramsMax:
          ingredient.quantityMax != null && ingredient.quantityMax > ingredient.quantity
            ? ingredient.quantityMax * massFactor
            : null,
        isEstimated: false,
      }
    }
  }

  // Tier 3: Built-in pantry density lookup for volume units
  const vol = resolveBaseVolumeCups(ingredient, options)
  if (vol != null) {
    const gramsPerCup = lookupGramsPerCup(ingredient.name)
    if (gramsPerCup != null) {
      return {
        grams: vol.cups * gramsPerCup,
        gramsMax: vol.cupsMax != null ? vol.cupsMax * gramsPerCup : null,
        isEstimated: true,
      }
    }
  }

  // Tier 4: Graceful passthrough
  return null
}

function formatMillilitersValue(ml: number): string {
  if (ml < 10) {
    const rounded = Math.round(ml * 2) / 2
    return `${rounded} mL`
  }
  return `${Math.round(ml)} mL`
}

function formatKitchenSpoonsValue(cups: number): string {
  if (cups >= 1 - 0.01) {
    const qty = formatKitchenNumber(cups)
    return `${qty} ${pluralizeUnit('cup', cups)}`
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

function formatGramsValue(grams: number): string {
  if (grams < 10) {
    const rounded = Math.round(grams * 10) / 10
    return `${rounded} g`
  }
  return `${Math.round(grams)} g`
}

function formatOuncesValue(grams: number): string {
  const oz = grams / GRAMS_PER_OUNCE
  if (oz < 10) {
    return `${Number(oz.toFixed(1))} oz`
  }
  return `${Math.round(oz * 2) / 2} oz`
}

export interface FormattedIngredient {
  amountText: string
  nameText: string
  noteText: string | null
  isWeightMode: boolean
  isEstimatedWeight: boolean
  unitStepped?: boolean
}

/**
 * Formats an ingredient row according to multiplier and measureMode
 * ('volume' | 'grams' | 'ounces' | 'ml' | 'spoons').
 */
export function formatIngredientForDisplay(
  ingredient: Pick<
    Ingredient,
    'quantity' | 'quantityMax' | 'unit' | 'weightGrams' | 'weightIsEstimated' | 'name' | 'note'
  >,
  multiplier: number,
  measureMode: MeasureMode,
  options?: FormatDisplayOptions,
): FormattedIngredient {
  const treatOzAsFluid = options?.recipeType === 'drink'

  if (measureMode === 'ml' || measureMode === 'spoons') {
    const vol = resolveBaseVolumeCups(ingredient, { treatOzAsFluid })
    if (vol) {
      const scaledCups = vol.cups * multiplier
      const scaledMax = vol.cupsMax != null ? vol.cupsMax * multiplier : null

      let amountText: string
      if (measureMode === 'ml') {
        const minStr = formatMillilitersValue(scaledCups * ML_PER_CUP)
        const maxStr = scaledMax != null ? formatMillilitersValue(scaledMax * ML_PER_CUP) : null
        amountText =
          maxStr && maxStr !== minStr ? `${minStr.replace(/ mL$/, '')}–${maxStr}` : minStr
      } else {
        const minStr = formatKitchenSpoonsValue(scaledCups)
        const maxStr = scaledMax != null ? formatKitchenSpoonsValue(scaledMax) : null
        amountText = maxStr && maxStr !== minStr ? `${minStr}–${maxStr}` : minStr
      }

      return {
        amountText,
        nameText: ingredient.name,
        noteText: ingredient.note,
        isWeightMode: true,
        isEstimatedWeight: false,
      }
    }
  }

  if (measureMode === 'grams' || measureMode === 'ounces') {
    const resolved = resolveBaseWeightGrams(ingredient, { treatOzAsFluid })
    if (resolved) {
      const scaledGrams = resolved.grams * multiplier
      const scaledMax = resolved.gramsMax != null ? resolved.gramsMax * multiplier : null
      const prefix = resolved.isEstimated ? '~' : ''

      let amountText: string
      if (measureMode === 'grams') {
        const minStr = formatGramsValue(scaledGrams)
        const maxStr = scaledMax != null ? formatGramsValue(scaledMax) : null
        amountText =
          maxStr && maxStr !== minStr
            ? `${prefix}${minStr.replace(/ g$/, '')}–${maxStr}`
            : `${prefix}${minStr}`
      } else {
        const minStr = formatOuncesValue(scaledGrams)
        const maxStr = scaledMax != null ? formatOuncesValue(scaledMax) : null
        amountText =
          maxStr && maxStr !== minStr
            ? `${prefix}${minStr.replace(/ oz$/, '')}–${maxStr}`
            : `${prefix}${minStr}`
      }

      return {
        amountText,
        nameText: ingredient.name,
        noteText: ingredient.note,
        isWeightMode: true,
        isEstimatedWeight: resolved.isEstimated,
      }
    }
  }

  // Volume / graceful passthrough
  if (ingredient.unit && ingredient.quantity != null && ingredient.quantity > 0) {
    const stepped = formatSmartVolumeAmount(
      ingredient.quantity,
      ingredient.quantityMax,
      ingredient.unit,
      ingredient.name,
      multiplier,
      { treatOzAsFluid },
    )
    return {
      amountText: stepped.amountText,
      nameText: ingredient.name,
      noteText: ingredient.note,
      isWeightMode: false,
      isEstimatedWeight: false,
      unitStepped: stepped.unitStepped,
    }
  }

  const qtyText = formatScaledQuantity(ingredient.quantity, ingredient.quantityMax, multiplier)
  const effectiveAmount =
    (ingredient.quantityMax ?? ingredient.quantity ?? 1) * multiplier

  if (ingredient.unit) {
    const unitText = pluralizeUnit(ingredient.unit, effectiveAmount)
    const amountText = [qtyText, unitText].filter(Boolean).join(' ')
    return {
      amountText,
      nameText: ingredient.name,
      noteText: ingredient.note,
      isWeightMode: false,
      isEstimatedWeight: false,
    }
  }

  // Unitless count item (e.g., "1 egg" -> "2 eggs")
  const nameText =
    ingredient.quantity != null
      ? pluralizeCountIngredientName(ingredient.name, effectiveAmount)
      : ingredient.name

  return {
    amountText: qtyText,
    nameText,
    noteText: ingredient.note,
    isWeightMode: false,
    isEstimatedWeight: false,
  }
}
