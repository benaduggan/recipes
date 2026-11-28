import type { MeasureMode, Recipe } from './types'
import { formatIngredientForDisplay } from './density'
import { formatMultiplier, formatServingsCount } from './scaling'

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
  >,
  opts: PlainTextOptions,
): string {
  const lines: string[] = []
  lines.push(recipe.title)
  lines.push('='.repeat(Math.min(recipe.title.length, 48)))

  const meta: string[] = []
  const scaledServings = formatServingsCount(recipe.servings, opts.multiplier)
  const batchSuffix =
    Math.abs(opts.multiplier - 1) > 0.01 ? ` (${formatMultiplier(opts.multiplier)} batch)` : ''
  meta.push(`Yield: ${scaledServings} ${recipe.servingsUnit}${batchSuffix}`)

  const activeTemp =
    opts.highAltitude && recipe.altitudeTempF ? recipe.altitudeTempF : recipe.ovenTempF
  if (activeTemp) {
    meta.push(
      opts.highAltitude && recipe.altitudeTempF
        ? `Oven: ${activeTemp}°F (High Altitude)`
        : `Oven: ${activeTemp}°F`,
    )
  }

  if (recipe.prepTimeMin) meta.push(`Prep: ${recipe.prepTimeMin} min`)
  if (opts.highAltitude && recipe.altitudeCookTimeNote) {
    meta.push(`Bake/Cook: ${recipe.altitudeCookTimeNote}`)
  } else if (recipe.cookTimeMin) {
    meta.push(`Cook: ${recipe.cookTimeMin} min`)
  }
  if (recipe.panSize) meta.push(`Pan: ${recipe.panSize}`)
  if (opts.highAltitude) meta.push(`Mode: High Altitude (${opts.altitudeFt.toLocaleString()} ft)`)
  if (opts.measureMode === 'grams') meta.push('Units: Weight (g)')
  if (opts.measureMode === 'ounces') meta.push('Units: Weight (oz)')

  lines.push(meta.join(' · '))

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
    const fmt = formatIngredientForDisplay(ing, opts.multiplier, opts.measureMode)
    const parts = [fmt.amountText, fmt.nameText].filter(Boolean).join(' ')
    const notePart = fmt.noteText ? `, ${fmt.noteText}` : ''
    const altPart =
      opts.highAltitude && ing.altitudeNote ? `  [High Altitude: ${ing.altitudeNote}]` : ''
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

  if (opts.highAltitude && recipe.altitudeNotes) {
    lines.push('')
    lines.push(`HIGH ALTITUDE NOTES (${opts.altitudeFt.toLocaleString()} ft)`)
    lines.push(recipe.altitudeNotes)
  }

  return lines.join('\n')
}
