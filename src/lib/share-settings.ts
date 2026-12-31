import { z } from 'zod'
import type { MeasureMode, RecipeType } from './types'

export interface CookingState {
  multiplier: number
  measureMode: MeasureMode
  highAltitude: boolean
}

export const CookingSearchSchema = z.object({
  multiplier: z.number().min(0.1).max(50).optional().catch(undefined),
  measureMode: z.enum(['volume', 'grams', 'ounces', 'ml', 'spoons']).optional().catch(undefined),
  highAltitude: z.boolean().optional().catch(undefined),
})

export type CookingDefaults = z.infer<typeof CookingSearchSchema>

export function resolveCookingDefaults(
  recipeType: RecipeType,
  defaults: CookingDefaults = {},
  defaultHighAltitudeOn = false,
): CookingState {
  const availableModes: MeasureMode[] = recipeType === 'drink'
    ? ['volume', 'ml', 'spoons', 'grams']
    : ['volume', 'grams', 'ounces']
  return {
    multiplier: defaults.multiplier ?? 1,
    measureMode: defaults.measureMode && availableModes.includes(defaults.measureMode)
      ? defaults.measureMode
      : 'volume',
    highAltitude: recipeType !== 'drink' && (defaults.highAltitude ?? defaultHighAltitudeOn),
  }
}

export function buildSharePath(token: string, defaults: CookingState, preview = false): string {
  const multiplier = Number(defaults.multiplier.toFixed(4))
  const params = new URLSearchParams({
    multiplier: String(multiplier),
    measureMode: defaults.measureMode,
    highAltitude: String(defaults.highAltitude),
  })
  if (preview) params.set('preview', 'true')
  return `/share/${encodeURIComponent(token)}?${params}`
}

export function buildPrivateRecipePathFromShare(
  recipe: { id: string; parentRecipeId: string | null },
  defaults: CookingDefaults,
): string {
  const rootId = recipe.parentRecipeId ?? recipe.id
  const params = new URLSearchParams()
  if (recipe.parentRecipeId) params.set('remix', recipe.id)
  params.set('shared', 'true')
  if (defaults.multiplier !== undefined) params.set('multiplier', String(defaults.multiplier))
  if (defaults.measureMode !== undefined) params.set('measureMode', defaults.measureMode)
  if (defaults.highAltitude !== undefined) params.set('highAltitude', String(defaults.highAltitude))
  return `/recipes/${encodeURIComponent(rootId)}?${params}`
}
