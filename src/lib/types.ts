import { z } from 'zod'
import { AllergenKeySchema, type AllergenKey } from './allergens'

export { AllergenKeySchema, type AllergenKey }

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
  recipeLabel?: string | null
  authorName: string
  body: string
  createdAt: string
  updatedAt: string
  photos: Photo[]
}

export interface RemixTabSummary {
  id: string
  remixLabel: string
  remixNote: string | null
  createdBy: string
  updatedAt: string
}

export interface Recipe {
  id: string
  shareToken: string | null
  parentRecipeId: string | null
  remixLabel: string | null
  remixNote: string | null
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
  allergens: AllergenKey[]
  allergensReviewed: boolean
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
  parentRecipeId: string | null
  remixLabel: string | null
  remixCount: number
  matchedRemix?: { id: string; remixLabel: string } | null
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
  ingredients: Ingredient[]
  tags: Tag[]
  allergens: AllergenKey[]
  allergensReviewed: boolean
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
  parentRecipeId?: string | null
  remixLabel?: string | null
  remixNote?: string | null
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
  allergens?: AllergenKey[]
  allergensReviewed?: boolean
}

export interface UserProfile {
  favoriteRecipeIds: string[]
  userKey: string
  displayName: string | null
  avoidAllergens: AllergenKey[]
  dietaryNotes: string | null
  updatedAt: string | null
}

export interface AppSettings {
  defaultAltitudeFt: number
  altitudeDefaultOn: boolean
  aiConfigured: boolean
  aiModel: string
}

export type FeedbackCategory = 'recipe-request' | 'feature' | 'bug' | 'ux' | 'other'
export type FeedbackStatus = 'open' | 'resolved'

export interface AppFeedback {
  id: string
  category: FeedbackCategory
  summary: string
  details: string
  submittedBy: string
  pageContext: string | null
  status: FeedbackStatus
  createdAt: string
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
  rootRecipeId: string
  remixLabel: string | null
  remixNote: string | null
  recipeType: RecipeType
  title: string
  description: string | null
  notes: string | null
  tags: string[]
  remixes: Array<{
    id: string
    remixLabel: string
    remixNote: string | null
  }>
  baseServings: number
  servingsUnit: string
  multiplier: number
  measureMode: MeasureMode
  highAltitude: boolean
  altitudeEnabled: boolean
  altitudeFt: number
  ovenTempF: number | null
  altitudeTempF: number | null
  prepTimeMin: number | null
  cookTimeMin: number | null
  panSize: string | null
  scalingNotes: string | null
  altitudeCookTimeNote: string | null
  altitudeNotes: string | null
  sourceUrl: string | null
  allergens: AllergenKey[]
  allergensReviewed: boolean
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
  totalRecipes: number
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

export const RecipeInputSchema = z
  .object({
    parentRecipeId: z.string().trim().min(1).nullable().optional(),
    remixLabel: z.string().trim().max(80).nullable().optional(),
    remixNote: z.string().trim().max(1000).nullable().optional(),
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
    allergens: z.array(AllergenKeySchema).optional().default([]),
    allergensReviewed: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.parentRecipeId) {
      if (!val.remixLabel?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['remixLabel'],
          message: 'Remix tab name is required',
        })
      }
      if (!val.remixNote?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['remixNote'],
          message: 'Please explain why you remixed this recipe or what makes your version special',
        })
      }
    }
  })

export type RecipeInput = z.infer<typeof RecipeInputSchema>

export const AiRemixProposalSchema = z.object({
  remixLabel: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe('Short, catchy tab name for this remix, e.g. "Brown Butter" or "Spicy Rye Twist"'),
  remixNote: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe('Clear 1-2 sentence explanation of why this remix exists and what makes it different'),
  title: z.string().trim().min(1).max(200).describe('Recipe title (usually same as original)'),
  description: z.string().nullable().describe('Short summary of this remixed version'),
  notes: z.string().nullable().describe('Optional extra tips or variations'),
  servings: z.number().positive().describe('Base yield (1x)'),
  servingsUnit: z.string().describe('Yield unit, e.g. "servings" or "cocktail"'),
  prepTimeMin: z.number().int().nullable().describe('Active prep time in minutes'),
  cookTimeMin: z.number().int().nullable().describe('Cook/bake/infuse time in minutes'),
  ovenTempF: z.number().int().nullable().describe('Oven temp in °F if applicable, else null'),
  panSize: z.string().nullable().describe('Pan/cookware size or glassware/tools'),
  scalingNotes: z.string().nullable().describe('Optional batching/scaling hint'),
  ingredients: z.array(
    z.object({
      sectionHeader: z.string().nullable(),
      quantity: z.number().nullable(),
      quantityMax: z.number().nullable(),
      unit: z.string().nullable(),
      weightGrams: z.number().nullable(),
      name: z.string(),
      note: z.string().nullable(),
      badge: z.string().nullable(),
      altitudeNote: z.string().nullable(),
    }),
  ),
  steps: z.array(
    z.object({
      sectionHeader: z.string().nullable(),
      body: z.string(),
    }),
  ),
  tags: z.array(z.string()).describe('Relevant lowercase hyphenated tags'),
  allergens: z
    .array(AllergenKeySchema)
    .default([])
    .describe('Canonical allergen keys present in this remixed recipe'),
})

export type AiRemixProposal = z.infer<typeof AiRemixProposalSchema>

export const AiRecipeEditProposalSchema = z.object({
  changeSummary: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe('Short 1-sentence summary of what this edit updates on the recipe'),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  servings: z.number().positive().max(1000).optional(),
  servingsUnit: z.string().trim().min(1).max(60).optional(),
  prepTimeMin: z.number().int().min(0).max(10000).nullable().optional(),
  cookTimeMin: z.number().int().min(0).max(10000).nullable().optional(),
  ovenTempF: z.number().int().min(50).max(1200).nullable().optional(),
  panSize: z.string().trim().max(160).nullable().optional(),
  scalingNotes: z.string().trim().max(1000).nullable().optional(),
  altitudeEnabled: z.boolean().optional(),
  altitudeTempF: z.number().int().min(50).max(1200).nullable().optional(),
  altitudeCookTimeNote: z.string().trim().max(300).nullable().optional(),
  altitudeNotes: z.string().trim().max(2000).nullable().optional(),
  allergens: z.array(AllergenKeySchema).optional(),
  tags: z.array(z.string()).optional(),
  ingredients: AiRemixProposalSchema.shape.ingredients.optional(),
  steps: AiRemixProposalSchema.shape.steps.optional(),
})

export type AiRecipeEditProposal = z.infer<typeof AiRecipeEditProposalSchema>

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
  allergens: z
    .array(AllergenKeySchema)
    .default([])
    .describe('Canonical allergen keys present in the recipe ingredients'),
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
