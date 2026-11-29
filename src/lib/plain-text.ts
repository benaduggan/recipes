import type { MeasureMode, Recipe } from './types'
import { formatIngredientForDisplay } from './density'
import { formatMultiplier, formatServingsCount, formatYieldUnit } from './scaling'

export interface PlainTextOptions {
  multiplier: number
  measureMode: MeasureMode
  highAltitude: boolean
  altitudeFt: number
}

/**
 * Renders the currently scaled, weight/volume-toggled, and high-altitude-adjusted
 * recipe as clean plain text suitable for texting or grocery lists.
 */
export function formatRecipePlainText(
  recipe: Pick<
    Recipe,
    | 'title'
    | 'description'
    | 'servings'
    | 'servingsUnit'
    | 'prepTimeMin'
    | 'cookTimeMin'
    | 'ovenTempF'
    | 'panSize'
    | 'scalingNotes'
    | 'altitudeEnabled'
    | 'altitudeTempF'
    | 'altitudeCookTimeNote'
    | 'altitudeNotes'
    | 'ingredients'
    | 'steps'
  > & {
    recipeType?: Recipe['recipeType']
    notes?: Recipe['notes']
    remixLabel?: Recipe['remixLabel']
    remixNote?: Recipe['remixNote']
  },
  opts: PlainTextOptions,
): string {
  const isDrink = recipe.recipeType === 'drink'
  const lines: string[] = []
  const displayTitle = recipe.remixLabel
    ? `${recipe.title} (${recipe.remixLabel})`
    : recipe.title
  lines.push(displayTitle)
  lines.push('='.repeat(Math.min(displayTitle.length, 48)))

  const meta: string[] = []
  const scaledServings = formatServingsCount(recipe.servings, opts.multiplier)
  const scaledUnit = formatYieldUnit(recipe.servingsUnit, recipe.servings * opts.multiplier)
  const batchSuffix =
    Math.abs(opts.multiplier - 1) > 0.01 ? ` (${formatMultiplier(opts.multiplier)} batch)` : ''
  meta.push(`Yield: ${scaledServings} ${scaledUnit}${batchSuffix}`)

  if (!isDrink) {
    const activeTemp =
      opts.highAltitude && recipe.altitudeTempF ? recipe.altitudeTempF : recipe.ovenTempF
    if (activeTemp) {
      meta.push(
        opts.highAltitude && recipe.altitudeTempF
          ? `Oven: ${activeTemp}°F (High Altitude)`
          : `Oven: ${activeTemp}°F`,
      )
    }
  }

  if (recipe.prepTimeMin) meta.push(`Prep: ${recipe.prepTimeMin} min`)
  if (!isDrink && opts.highAltitude && recipe.altitudeCookTimeNote) {
    meta.push(`Bake/Cook: ${recipe.altitudeCookTimeNote}`)
  } else if (recipe.cookTimeMin) {
    meta.push(`${isDrink ? 'Infuse/Cook' : 'Cook'}: ${recipe.cookTimeMin} min`)
  }
  if (recipe.panSize) meta.push(`${isDrink ? 'Glassware' : 'Pan'}: ${recipe.panSize}`)
  if (!isDrink && opts.highAltitude) {
    meta.push(`Mode: High Altitude (${opts.altitudeFt.toLocaleString()} ft)`)
  }
  if (opts.measureMode === 'grams') meta.push('Units: Weight (g)')
  if (opts.measureMode === 'ounces') meta.push('Units: Weight (oz)')
  if (opts.measureMode === 'ml') meta.push('Units: Metric (mL)')
  if (opts.measureMode === 'spoons') meta.push('Units: Spoons (tbsp/tsp)')

  lines.push(meta.join(' · '))

  if (recipe.remixNote) {
    lines.push(`Remix note: ${recipe.remixNote}`)
  }

  if (recipe.scalingNotes && Math.abs(opts.multiplier - 1) > 0.01) {
    lines.push(`Batch note: ${recipe.scalingNotes}`)
  }

  lines.push('')
  lines.push('INGREDIENTS')
  let lastSection: string | null = null
  for (const ing of recipe.ingredients) {
    if (ing.sectionHeader && ing.sectionHeader !== lastSection) {
      lines.push(`\n[${ing.sectionHeader}]`)
      lastSection = ing.sectionHeader
    }
    const fmt = formatIngredientForDisplay(ing, opts.multiplier, opts.measureMode, {
      recipeType: recipe.recipeType,
    })
    const parts = [fmt.amountText, fmt.nameText].filter(Boolean).join(' ')
    const notePart = fmt.noteText ? `, ${fmt.noteText}` : ''
    const altPart =
      !isDrink && opts.highAltitude && ing.altitudeNote
        ? `  [High Altitude: ${ing.altitudeNote}]`
        : ''
    lines.push(`- ${parts}${notePart}${altPart}`)
  }

  lines.push('')
  lines.push('INSTRUCTIONS')
  let stepSection: string | null = null
  let stepNum = 1
  for (const step of recipe.steps) {
    if (step.sectionHeader && step.sectionHeader !== stepSection) {
      lines.push(`\n[${step.sectionHeader}]`)
      stepSection = step.sectionHeader
    }
    lines.push(`${stepNum}. ${step.body}`)
    stepNum += 1
  }

  if (recipe.notes) {
    lines.push('')
    lines.push('NOTES & VARIATIONS')
    lines.push(recipe.notes)
  }

  if (!isDrink && opts.highAltitude && recipe.altitudeNotes) {
    lines.push('')
    lines.push(`HIGH ALTITUDE NOTES (${opts.altitudeFt.toLocaleString()} ft)`)
    lines.push(recipe.altitudeNotes)
  }

  return lines.join('\n')
}
