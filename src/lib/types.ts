import { z } from 'zod'

export type RecipeType = 'food' | 'drink'

export interface Ingredient {
  id: string
  recipeId: string
  sortOrder: number
  sectionHeader: string | null
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  weightGrams: number | null
  weightIsEstimated: boolean
  name: string
  note: string | null
  badge: string | null
  altitudeNote: string | null
}

export interface Step {
  id: string
  recipeId: string
  sortOrder: number
  sectionHeader: string | null
  body: string
}

export interface Tag {
  id: string
  name: string
}

export interface Photo {
  id: string
  recipeId: string
  commentId: string | null
  filePath: string
  thumbPath: string
  caption: string | null
  uploadedBy: string
  createdAt: string
}

export interface Comment {
  id: string
  recipeId: string
  authorName: string
  body: string
  createdAt: string
  updatedAt: string
  photos: Photo[]
}

export interface Recipe {
  id: string
  shareToken: string | null
  recipeType: RecipeType
  title: string
  description: string | null
  notes: string | null
  servings: number
  servingsUnit: string
  prepTimeMin: number | null
  cookTimeMin: number | null
  ovenTempF: number | null
  panSize: string | null
  scalingNotes: string | null
  altitudeEnabled: boolean
  altitudeTempF: number | null
  altitudeCookTimeNote: string | null
  altitudeNotes: string | null
  heroPhotoId: string | null
  sourceUrl: string | null
  createdBy: string
  updatedBy: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  ingredients: Ingredient[]
  steps: Step[]
  tags: Tag[]
  photos: Photo[]
  comments: Comment[]
}

export interface RecipeSummary {
  id: string
  recipeType: RecipeType
  title: string
  description: string | null
  servings: number
  servingsUnit: string
  prepTimeMin: number | null
  cookTimeMin: number | null
  ovenTempF: number | null
  panSize: string | null
  altitudeEnabled: boolean
  heroPhoto: Photo | null
  tags: Tag[]
  commentCount: number
  lastCommentAt: string | null
  createdBy: string
  updatedBy: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface RecipeRevision {
  id: string
  recipeId: string
  snapshotJson: string
  editedBy: string
  createdAt: string
}

export interface RecipeSnapshot {
  recipeType?: RecipeType
  title: string
  description: string | null
  notes?: string | null
  servings: number
  servingsUnit: string
  prepTimeMin: number | null
  cookTimeMin: number | null
  ovenTempF: number | null
  panSize: string | null
  scalingNotes: string | null
  altitudeEnabled: boolean
  altitudeTempF: number | null
  altitudeCookTimeNote: string | null
  altitudeNotes: string | null
  heroPhotoId: string | null
  sourceUrl: string | null
  ingredients: Omit<Ingredient, 'id' | 'recipeId'>[]
  steps: Omit<Step, 'id' | 'recipeId'>[]
  tags: string[]
}

export interface AppSettings {
  defaultAltitudeFt: number
  altitudeDefaultOn: boolean
  aiConfigured: boolean
  aiModel: string
}

export interface BackupInfo {
  filename: string
  sizeBytes: number
  createdAt: string
}

export type MeasureMode = 'volume' | 'grams' | 'ounces' | 'ml' | 'spoons'

export interface LiveRecipeContext {
  kind: 'recipe'
  recipeId: string
  recipeType: RecipeType
  title: string
  description: string | null
  notes: string | null
  baseServings: number
  servingsUnit: string
  multiplier: number
  measureMode: MeasureMode
  highAltitude: boolean
  altitudeFt: number
  ovenTempF: number | null
  altitudeTempF: number | null
  prepTimeMin: number | null
  cookTimeMin: number | null
  panSize: string | null
  scalingNotes: string | null
  altitudeCookTimeNote: string | null
  altitudeNotes: string | null
  ingredients: Array<{
    display: string
    name: string
    note: string | null
    altitudeNote: string | null
    sectionHeader: string | null
  }>
  steps: Array<{
    number: number
    sectionHeader: string | null
    body: string
  }>
  recentComments: Array<{
    authorName: string
    body: string
    createdAt: string
  }>
}

export interface LiveHomeContext {
  kind: 'home'
  altitudeFt: number
  recipes: Array<{
    id: string
    recipeType: RecipeType
    title: string
    tags: string[]
    keyIngredients: string[]
  }>
}

export type LivePageContext = LiveRecipeContext | LiveHomeContext

export const IngredientInputSchema = z.object({
  id: z.string().optional(),
  sortOrder: z.number().int().min(0),
  sectionHeader: z.string().trim().nullable().optional(),
  quantity: z.number().positive().nullable().optional(),
  quantityMax: z.number().positive().nullable().optional(),
  unit: z.string().trim().nullable().optional(),
  weightGrams: z.number().positive().nullable().optional(),
  weightIsEstimated: z.boolean().optional().default(false),
  name: z.string().trim().min(1, 'Ingredient name is required'),
  note: z.string().trim().nullable().optional(),
  badge: z.string().trim().nullable().optional(),
  altitudeNote: z.string().trim().nullable().optional(),
})

export const StepInputSchema = z.object({
  id: z.string().optional(),
  sortOrder: z.number().int().min(0),
  sectionHeader: z.string().trim().nullable().optional(),
  body: z.string().trim().min(1, 'Step text is required'),
})

export const RecipeInputSchema = z.object({
  recipeType: z.enum(['food', 'drink']).optional().default('food'),
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  servings: z.number().positive().max(1000).default(4),
  servingsUnit: z.string().trim().min(1).max(60).default('servings'),
  prepTimeMin: z.number().int().min(0).max(10000).nullable().optional(),
  cookTimeMin: z.number().int().min(0).max(10000).nullable().optional(),
  ovenTempF: z.number().int().min(50).max(1200).nullable().optional(),
  panSize: z.string().trim().max(160).nullable().optional(),
  scalingNotes: z.string().trim().max(1000).nullable().optional(),
  altitudeEnabled: z.boolean().optional().default(false),
  altitudeTempF: z.number().int().min(50).max(1200).nullable().optional(),
  altitudeCookTimeNote: z.string().trim().max(300).nullable().optional(),
  altitudeNotes: z.string().trim().max(2000).nullable().optional(),
  heroPhotoId: z.string().nullable().optional(),
  sourceUrl: z.string().trim().max(2000).nullable().optional(),
  authorName: z.string().trim().min(1, 'Display name is required').max(80),
  ingredients: z.array(IngredientInputSchema).default([]),
  steps: z.array(StepInputSchema).default([]),
  tags: z.array(z.string().trim().min(1).max(60)).default([]),
  photoIds: z.array(z.string()).optional(),
})

export type RecipeInput = z.infer<typeof RecipeInputSchema>

export const AiExtractedRecipeSchema = z.object({
  recipeType: z
    .enum(['food', 'drink'])
    .describe('Classify as "drink" for cocktails, mocktails, smoothies, coffee/tea, punches, or beverages; otherwise "food"'),
  title: z.string().describe('Clean, concise recipe title'),
  description: z
    .string()
    .nullable()
    .describe('1-2 sentence warm summary of the dish or drink'),
  notes: z
    .string()
    .nullable()
    .describe('Optional non-step tips, variations, spirit swaps, or serving suggestions'),
  servings: z.number().positive().describe('Numeric base yield, e.g. 6 or 1'),
  servingsUnit: z
    .string()
    .describe('Unit for yield, e.g. "servings", "cocktail", "drinks", "cookies", "loaves"'),
  prepTimeMin: z.number().int().nullable().describe('Active prep time in minutes'),
  cookTimeMin: z.number().int().nullable().describe('Cook, bake, or infuse time in minutes (null for cold/no-cook drinks)'),
  ovenTempF: z
    .number()
    .int()
    .nullable()
    .describe('Oven temperature in Fahrenheit if applicable (null for drinks and stovetop dishes)'),
  panSize: z
    .string()
    .nullable()
    .describe('Pan/cookware size for food (e.g. "8x8 inch baking dish") or glassware/tools for drinks (e.g. "Rocks glass · cocktail shaker")'),
  scalingNotes: z
    .string()
    .nullable()
    .describe('Optional hint for doubling/halving pan size, bake time, or pitcher batching'),
  ingredients: z.array(
    z.object({
      sectionHeader: z
        .string()
        .nullable()
        .describe('Optional group header like "For the Sauce"'),
      quantity: z
        .number()
        .nullable()
        .describe('Numeric base 1x amount; null for "to taste" or "pinch"'),
      quantityMax: z
        .number()
        .nullable()
        .describe('Upper bound if ingredient is a range like 1-2 cups'),
      unit: z
        .string()
        .nullable()
        .describe('Normalized unit like "cup", "tbsp", "tsp", "oz", "can", "box"'),
      weightGrams: z
        .number()
        .nullable()
        .describe(
          'Estimated 1x weight in grams for volume/weight ingredients; null for count-only items like eggs or cans',
        ),
      name: z.string().describe('Ingredient name without quantity or prep note'),
      note: z
        .string()
        .nullable()
        .describe('Preparation note like "melted", "drained", "finely diced"'),
      badge: z
        .string()
        .nullable()
        .describe('Optional dietary/variant callout badge'),
      altitudeNote: z
        .string()
        .nullable()
        .describe('Optional inline high-altitude adjustment for this ingredient'),
    }),
  ),
  steps: z.array(
    z.object({
      sectionHeader: z.string().nullable().describe('Optional section heading'),
      body: z.string().describe('Clear, concise cooking instruction step'),
    }),
  ),
  tags: z
    .array(z.string())
    .describe('3-6 lowercase hyphenated tags, preferring existing tags when provided'),
  altitudeEnabled: z
    .boolean()
    .describe('True if baking/leavened/altitude-sensitive dish with suggested adjustments'),
  altitudeTempF: z
    .number()
    .int()
    .nullable()
    .describe('Suggested high-altitude oven temp in °F if applicable'),
  altitudeCookTimeNote: z
    .string()
    .nullable()
    .describe('Suggested high-altitude bake time note if applicable'),
  altitudeNotes: z
    .string()
    .nullable()
    .describe('General high-altitude tips if applicable'),
})

export type AiExtractedRecipe = z.infer<typeof AiExtractedRecipeSchema>
