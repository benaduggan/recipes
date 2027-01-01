import { z } from 'zod'
import { lookupAllergenSwaps } from '@/lib/allergens'
import { convertKitchenMeasurement } from '@/lib/converter'
import { formatIngredientForDisplay } from '@/lib/density'
import {
  AllergenKeySchema,
  type AllergenKey,
  type LivePageContext,
  type RecipeInput,
} from '@/lib/types'
import {
  createComment,
  createFeedback,
  createRecipe,
  getAppSettings,
  getLibrarySnapshotForAi,
  getRecipeById,
  getRecipeFamilyBundle,
  listRecipes,
  updateRecipe,
} from './recipes'

export interface SharedToolContext {
  authorName: string
  pageContext?: LivePageContext | null
  currentPath?: string | null
  pageContextLabel?: string
  publicBaseUrl?: string
  dietaryRestrictions?: {
    avoidAllergens: AllergenKey[]
    dietaryNotes: string | null
  }
}

export function formatAppUrl(relativePath: string, publicBaseUrl?: string): string {
  const base = (publicBaseUrl || '').trim().replace(/\/+$/, '')
  if (!base) return relativePath
  return `${base}${relativePath.startsWith('/') ? relativePath : `/${relativePath}`}`
}

export function describePageContextForLog(
  pageContext: LivePageContext | null | undefined,
  currentPath?: string | null,
): string {
  if (pageContext?.kind === 'recipe') {
    const remixPart = pageContext.remixLabel ? ` [${pageContext.remixLabel}]` : ''
    return `Recipe: ${pageContext.title}${remixPart} (/recipes/${pageContext.rootRecipeId})`
  }
  if (currentPath && currentPath.trim()) {
    return currentPath.trim()
  }
  return 'Home / Recipe Library'
}

export const SearchRecipesInputSchema = z.object({
  query: z
    .string()
    .trim()
    .optional()
    .describe('Search terms such as dish names, ingredients, or cooking techniques'),
  recipeType: z
    .enum(['food', 'drink'])
    .optional()
    .describe('Filter to only food or only drink recipes'),
  tags: z
    .array(z.string().trim().min(1))
    .optional()
    .describe('Lowercase hyphenated tags; all provided tags must match'),
  excludeAllergens: z
    .array(AllergenKeySchema)
    .optional()
    .describe(
      'Allergen keys to exclude (recipes containing any of these are omitted unless a safe remix matches)',
    ),
  limit: z.number().int().min(1).max(20).optional().default(10),
})

export const GetRecipeInputSchema = z.object({
  recipeId: z.string().trim().min(1).describe('The recipe ID from search_recipes or context'),
  remixId: z
    .string()
    .trim()
    .optional()
    .describe('Optional remix ID to view a specific remix tab'),
})

export const CheckAllergensAndSwapsInputSchema = z.object({
  allergens: z
    .array(AllergenKeySchema)
    .optional()
    .describe(
      'Allergen keys to get swap guidance for (defaults to user profile or detected allergens)',
    ),
  recipeId: z
    .string()
    .trim()
    .optional()
    .describe('Optional recipe ID to inspect ingredients from'),
  ingredients: z
    .array(z.string().trim().min(1))
    .optional()
    .describe('Optional explicit list of ingredient names to check for allergens'),
  context: z
    .enum(['baking', 'savory', 'drink', 'general'])
    .optional()
    .describe('Culinary context for tailoring swap advice'),
})

export const ConvertMeasurementInputSchema = z.object({
  amount: z.number().describe('Numeric amount to convert, e.g. 1.5, 200, or 375'),
  fromUnit: z
    .enum([
      'tsp',
      'tbsp',
      'fl_oz',
      'cup',
      'pint',
      'quart',
      'ml',
      'l',
      'stick',
      'g',
      'kg',
      'oz',
      'lb',
      'F',
      'C',
    ])
    .describe('Source unit key'),
  ingredient: z
    .string()
    .trim()
    .optional()
    .describe(
      'Optional ingredient name (e.g. "all-purpose flour", "brown sugar", "butter", "honey") for volume↔weight conversion',
    ),
})

export const SubmitFeedbackInputSchema = z.object({
  category: z
    .enum(['recipe-request', 'feature', 'bug', 'ux', 'other'])
    .describe(
      'Use "recipe-request" when someone wants a recipe added to the family book; "feature" for new app capabilities; "bug" for broken behavior; "ux" for design/usability feedback; "other" otherwise.',
    ),
  summary: z
    .string()
    .trim()
    .min(3)
    .max(200)
    .describe('Short title summarizing the request or issue'),
  details: z
    .string()
    .trim()
    .min(3)
    .max(2000)
    .describe(
      'Clear details from the conversation so whoever reviews Settings understands the context',
    ),
})

export function executeSearchRecipes(
  args: z.infer<typeof SearchRecipesInputSchema>,
  ctx?: SharedToolContext,
) {
  const { query, recipeType, tags, excludeAllergens, limit } = args
  const matches = listRecipes({
    q: query || undefined,
    recipeType,
    tags: tags && tags.length > 0 ? tags : undefined,
    excludeAllergens:
      excludeAllergens && excludeAllergens.length > 0 ? excludeAllergens : undefined,
  })
  return {
    totalMatches: matches.length,
    recipes: matches.slice(0, limit ?? 10).map((r) => ({
      id: r.id,
      url: formatAppUrl(`/recipes/${r.id}`, ctx?.publicBaseUrl),
      title: r.title,
      recipeType: r.recipeType,
      description: r.description,
      tags: r.tags.map((t) => t.name),
      allergens: r.allergens,
      allergensReviewed: r.allergensReviewed,
      servings: `${r.servings} ${r.servingsUnit}`,
      prepTimeMin: r.prepTimeMin,
      cookTimeMin: r.cookTimeMin,
      remixCount: r.remixCount,
      matchedRemix: r.matchedRemix ?? null,
      keyIngredients: r.ingredients.slice(0, 10).map((i) => i.name),
    })),
  }
}

export function executeGetRecipe(
  args: z.infer<typeof GetRecipeInputSchema>,
  ctx?: SharedToolContext,
) {
  const { recipeId, remixId } = args
  const bundle = getRecipeFamilyBundle(recipeId, remixId)
  if (!bundle) {
    return { found: false as const, error: `Recipe "${recipeId}" was not found.` }
  }

  const r = bundle.activeRecipe
  const relativeUrl =
    r.id === bundle.rootRecipe.id
      ? `/recipes/${bundle.rootRecipe.id}`
      : `/recipes/${bundle.rootRecipe.id}?remix=${r.id}`
  return {
    found: true as const,
    id: r.id,
    rootRecipeId: bundle.rootRecipe.id,
    url: formatAppUrl(relativeUrl, ctx?.publicBaseUrl),
    title: r.title,
    recipeType: r.recipeType,
    remixLabel: r.remixLabel,
    remixNote: r.remixNote,
    description: r.description,
    notes: r.notes,
    servings: `${r.servings} ${r.servingsUnit}`,
    prepTimeMin: r.prepTimeMin,
    cookTimeMin: r.cookTimeMin,
    ovenTempF: r.ovenTempF,
    panSize: r.panSize,
    scalingNotes: r.scalingNotes,
    altitudeEnabled: r.altitudeEnabled,
    altitudeTempF: r.altitudeTempF,
    altitudeCookTimeNote: r.altitudeCookTimeNote,
    altitudeNotes: r.altitudeNotes,
    tags: r.tags.map((t) => t.name),
    allergens: r.allergens,
    allergensReviewed: r.allergensReviewed,
    ingredients: r.ingredients.map((ing) => {
      const fmt = formatIngredientForDisplay(ing, 1, 'volume', {
        recipeType: r.recipeType,
      })
      return [fmt.amountText, fmt.nameText, ing.note ? `(${ing.note})` : '']
        .filter(Boolean)
        .join(' ')
    }),
    steps: r.steps.map((s, idx) => `${idx + 1}. ${s.body}`),
    remixes: bundle.remixes.map((rm) => ({
      id: rm.id,
      remixLabel: rm.remixLabel,
      remixNote: rm.remixNote,
    })),
    recentComments: bundle.sharedComments.slice(-6).map((c) => ({
      authorName: c.authorName,
      body: c.recipeLabel ? `[${c.recipeLabel}] ${c.body}` : c.body,
      createdAt: c.createdAt,
    })),
  }
}

export function executeCheckAllergensAndSwaps(
  args: z.infer<typeof CheckAllergensAndSwapsInputSchema>,
  ctx: SharedToolContext,
) {
  const { allergens, recipeId, ingredients: rawIngredients, context } = args
  let resolvedIngredients: Array<{ name: string; note?: string | null }> = []
  let taggedAllergens: AllergenKey[] = []

  if (recipeId) {
    const bundle = getRecipeFamilyBundle(recipeId)
    if (bundle) {
      resolvedIngredients = bundle.activeRecipe.ingredients.map((i) => ({
        name: i.name,
        note: i.note,
      }))
      taggedAllergens = bundle.activeRecipe.allergens
    }
  } else if (rawIngredients && rawIngredients.length > 0) {
    resolvedIngredients = rawIngredients.map((name) => ({ name }))
  } else if (ctx.pageContext?.kind === 'recipe') {
    resolvedIngredients = ctx.pageContext.ingredients.map((i) => ({
      name: i.name,
      note: i.note,
    }))
    taggedAllergens = ctx.pageContext.allergens
  }

  const profileAvoid = ctx.dietaryRestrictions?.avoidAllergens ?? []
  const targetAllergens =
    allergens && allergens.length > 0
      ? allergens
      : profileAvoid.length > 0
        ? profileAvoid
        : taggedAllergens

  return {
    taggedAllergens,
    ...lookupAllergenSwaps({
      allergens: targetAllergens,
      ingredients: resolvedIngredients,
      context:
        context ??
        (ctx.pageContext?.kind === 'recipe' && ctx.pageContext.recipeType === 'drink'
          ? 'drink'
          : 'general'),
    }),
  }
}

export function executeConvertMeasurement(
  args: z.infer<typeof ConvertMeasurementInputSchema>,
) {
  return convertKitchenMeasurement(args)
}

export function executeSubmitFeedback(
  args: z.infer<typeof SubmitFeedbackInputSchema>,
  ctx: SharedToolContext,
) {
  const saved = createFeedback({
    category: args.category,
    summary: args.summary,
    details: args.details,
    submittedBy: ctx.authorName,
    pageContext:
      ctx.pageContextLabel ?? describePageContextForLog(ctx.pageContext, ctx.currentPath),
  })
  return {
    ok: true as const,
    id: saved.id,
    category: saved.category,
    summary: saved.summary,
    submittedBy: saved.submittedBy,
  }
}

export const SHARED_KITCHEN_TOOLS = {
  search_recipes: {
    title: 'Search Recipes',
    description:
      'Search the family recipe book by keyword (matches titles, ingredients, steps, notes, and tags), optional food/drink filter, tags, and/or excluded allergens.',
    inputSchema: SearchRecipesInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof SearchRecipesInputSchema>, ctx?: SharedToolContext) =>
      executeSearchRecipes(args, ctx),
  },
  get_recipe: {
    title: 'Get Recipe',
    description:
      'Fetch full details for a specific recipe by ID (ingredients, instructions, notes, allergens, sibling remix tabs, and recent family comments).',
    inputSchema: GetRecipeInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof GetRecipeInputSchema>, ctx?: SharedToolContext) =>
      executeGetRecipe(args, ctx),
  },
  check_allergens_and_swaps: {
    title: 'Check Allergens & Swaps',
    description:
      'Audit ingredients for hidden allergens and return culinary swap guidance (baking chemistry, ratios, and hidden-source watchouts) for specific allergens.',
    inputSchema: CheckAllergensAndSwapsInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (
      args: z.infer<typeof CheckAllergensAndSwapsInputSchema>,
      ctx: SharedToolContext,
    ) => executeCheckAllergensAndSwaps(args, ctx),
  },
  convert_measurement: {
    title: 'Convert Kitchen Measurement',
    description:
      'Convert kitchen volumes (tsp, tbsp, fl_oz, cup, pint, quart, ml, l, stick), weights (g, kg, oz, lb), volume↔weight using the app pantry density table, or oven temperatures (F ↔ C with convection).',
    inputSchema: ConvertMeasurementInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof ConvertMeasurementInputSchema>) =>
      executeConvertMeasurement(args),
  },
  submit_feedback: {
    title: 'Submit Feedback',
    description:
      'Log app feedback, a bug report, a UX suggestion, a feature request, or a recipe request into the database so it can be reviewed in Kitchen Settings.',
    inputSchema: SubmitFeedbackInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    execute: async (
      args: z.infer<typeof SubmitFeedbackInputSchema>,
      ctx: SharedToolContext,
    ) => executeSubmitFeedback(args, ctx),
  },
} as const

export const McpIngredientInputSchema = z.object({
  sectionHeader: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('Optional group header like "For the Sauce"'),
  quantity: z
    .number()
    .positive()
    .nullable()
    .optional()
    .describe('Numeric 1x base amount; omit/null for "to taste" or "pinch"'),
  quantityMax: z
    .number()
    .positive()
    .nullable()
    .optional()
    .describe('Upper bound for ranges like 1-2 cups'),
  unit: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('Normalized unit like "cup", "tbsp", "tsp", "fl oz", "oz", "g", "can"'),
  weightGrams: z
    .number()
    .positive()
    .nullable()
    .optional()
    .describe('Optional 1x base weight in grams'),
  name: z.string().trim().min(1).describe('Ingredient name without quantity or prep note'),
  note: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('Preparation note like "melted", "drained", "finely chopped"'),
  badge: z.string().trim().nullable().optional().describe('Optional short callout badge'),
  altitudeNote: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('Optional inline high-altitude adjustment for this ingredient'),
})

export const McpStepInputSchema = z.object({
  sectionHeader: z.string().trim().nullable().optional().describe('Optional section heading'),
  body: z.string().trim().min(1).describe('Clear cooking or mixing instruction step'),
})

export const CreateRecipeInputSchema = z.object({
  title: z.string().trim().min(1).max(200).describe('Recipe title'),
  recipeType: z
    .enum(['food', 'drink'])
    .optional()
    .default('food')
    .describe('Use "drink" for cocktails, mocktails, smoothies, or beverages; otherwise "food"'),
  description: z.string().trim().nullable().optional().describe('Short 1-2 sentence summary'),
  notes: z
    .string()
    .trim()
    .max(4000)
    .nullable()
    .optional()
    .describe('Optional tips, variations, or serving suggestions'),
  servings: z.number().positive().max(1000).optional().default(4).describe('Base 1x yield number'),
  servingsUnit: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .default('servings')
    .describe('Yield unit, e.g. "servings", "cocktail", "cookies"'),
  prepTimeMin: z.number().int().min(0).max(10000).nullable().optional(),
  cookTimeMin: z.number().int().min(0).max(10000).nullable().optional(),
  ovenTempF: z.number().int().min(50).max(1200).nullable().optional(),
  panSize: z
    .string()
    .trim()
    .max(160)
    .nullable()
    .optional()
    .describe('Pan/cookware size or drink glassware/tools'),
  scalingNotes: z.string().trim().max(1000).nullable().optional(),
  altitudeEnabled: z.boolean().optional().default(false),
  altitudeTempF: z.number().int().min(50).max(1200).nullable().optional(),
  altitudeCookTimeNote: z.string().trim().max(300).nullable().optional(),
  altitudeNotes: z.string().trim().max(2000).nullable().optional(),
  sourceUrl: z.string().trim().max(2000).nullable().optional(),
  ingredients: z.array(McpIngredientInputSchema).default([]),
  steps: z.array(McpStepInputSchema).default([]),
  tags: z
    .array(z.string().trim().min(1).max(60))
    .optional()
    .default([])
    .describe('Lowercase hyphenated tags'),
  allergens: z
    .array(AllergenKeySchema)
    .optional()
    .default([])
    .describe('Canonical allergen keys present in the recipe'),
  allergensReviewed: z.boolean().optional(),
})

export const CreateRemixInputSchema = z.object({
  parentRecipeId: z
    .string()
    .trim()
    .min(1)
    .describe('ID of the original recipe (or sibling remix) to attach this remix tab to'),
  remixLabel: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe('Short tab name for the remix, e.g. "Brown Butter" or "Dairy-Free"'),
  remixNote: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe('1-2 sentence explanation of what makes this remix different'),
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Optional recipe title override (defaults to parent title)'),
  description: z.string().trim().nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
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
  ingredients: z
    .array(McpIngredientInputSchema)
    .optional()
    .describe('Complete 1x base ingredient list for this remix (defaults to parent ingredients)'),
  steps: z
    .array(McpStepInputSchema)
    .optional()
    .describe('Complete instruction steps for this remix (defaults to parent steps)'),
  tags: z.array(z.string().trim().min(1).max(60)).optional(),
  allergens: z.array(AllergenKeySchema).optional(),
  allergensReviewed: z.boolean().optional(),
})

export const UpdateRecipeInputSchema = z.object({
  recipeId: z.string().trim().min(1).describe('ID of the recipe or remix to update in place'),
  changeSummary: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe('Short summary of what is being updated (shown to the user when approving)'),
  title: z.string().trim().min(1).max(200).optional(),
  recipeType: z.enum(['food', 'drink']).optional(),
  remixLabel: z.string().trim().max(80).nullable().optional(),
  remixNote: z.string().trim().max(1000).nullable().optional(),
  description: z.string().trim().nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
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
  sourceUrl: z.string().trim().max(2000).nullable().optional(),
  ingredients: z
    .array(McpIngredientInputSchema)
    .optional()
    .describe('Complete replacement 1x ingredient list (omit to keep existing ingredients)'),
  steps: z
    .array(McpStepInputSchema)
    .optional()
    .describe('Complete replacement instruction steps (omit to keep existing steps)'),
  tags: z.array(z.string().trim().min(1).max(60)).optional(),
  allergens: z.array(AllergenKeySchema).optional(),
  allergensReviewed: z.boolean().optional(),
})

export const AddCommentInputSchema = z.object({
  recipeId: z.string().trim().min(1).describe('ID of the recipe (or remix) to comment on'),
  body: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .describe('Cooking note, tweak, or "I Made This" comment'),
})

function mapMcpIngredients(
  rows: Array<z.infer<typeof McpIngredientInputSchema>>,
): RecipeInput['ingredients'] {
  return rows.map((ing, idx) => ({
    sortOrder: idx,
    sectionHeader: ing.sectionHeader ?? null,
    quantity: ing.quantity ?? null,
    quantityMax: ing.quantityMax ?? null,
    unit: ing.unit ?? null,
    weightGrams: ing.weightGrams ?? null,
    weightIsEstimated: false,
    name: ing.name,
    note: ing.note ?? null,
    badge: ing.badge ?? null,
    altitudeNote: ing.altitudeNote ?? null,
  }))
}

function mapMcpSteps(rows: Array<z.infer<typeof McpStepInputSchema>>): RecipeInput['steps'] {
  return rows.map((step, idx) => ({
    sortOrder: idx,
    sectionHeader: step.sectionHeader ?? null,
    body: step.body,
  }))
}

export function executeCreateRecipe(
  args: z.infer<typeof CreateRecipeInputSchema>,
  ctx: SharedToolContext,
) {
  const created = createRecipe({
    parentRecipeId: null,
    remixLabel: null,
    remixNote: null,
    recipeType: args.recipeType,
    title: args.title,
    description: args.description ?? null,
    notes: args.notes ?? null,
    servings: args.servings,
    servingsUnit: args.servingsUnit,
    prepTimeMin: args.prepTimeMin ?? null,
    cookTimeMin: args.cookTimeMin ?? null,
    ovenTempF: args.ovenTempF ?? null,
    panSize: args.panSize ?? null,
    scalingNotes: args.scalingNotes ?? null,
    altitudeEnabled: args.altitudeEnabled,
    altitudeTempF: args.altitudeTempF ?? null,
    altitudeCookTimeNote: args.altitudeCookTimeNote ?? null,
    altitudeNotes: args.altitudeNotes ?? null,
    heroPhotoId: null,
    sourceUrl: args.sourceUrl ?? null,
    authorName: ctx.authorName,
    ingredients: mapMcpIngredients(args.ingredients),
    steps: mapMcpSteps(args.steps),
    tags: args.tags,
    allergens: args.allergens,
    allergensReviewed: args.allergensReviewed,
  })

  return {
    ok: true as const,
    id: created.id,
    url: formatAppUrl(`/recipes/${created.id}`, ctx.publicBaseUrl),
    title: created.title,
    recipeType: created.recipeType,
    createdBy: created.createdBy,
    ingredientCount: created.ingredients.length,
    stepCount: created.steps.length,
    tags: created.tags.map((t) => t.name),
    allergens: created.allergens,
  }
}

export function executeCreateRemix(
  args: z.infer<typeof CreateRemixInputSchema>,
  ctx: SharedToolContext,
) {
  const parent = getRecipeById(args.parentRecipeId)
  if (!parent || parent.deletedAt) {
    return {
      ok: false as const,
      error: `Parent recipe "${args.parentRecipeId}" was not found.`,
    }
  }

  const created = createRecipe({
    parentRecipeId: parent.id,
    remixLabel: args.remixLabel,
    remixNote: args.remixNote,
    recipeType: parent.recipeType,
    title: args.title ?? parent.title,
    description: args.description !== undefined ? args.description : parent.description,
    notes: args.notes !== undefined ? args.notes : parent.notes,
    servings: args.servings ?? parent.servings,
    servingsUnit: args.servingsUnit ?? parent.servingsUnit,
    prepTimeMin: args.prepTimeMin !== undefined ? args.prepTimeMin : parent.prepTimeMin,
    cookTimeMin: args.cookTimeMin !== undefined ? args.cookTimeMin : parent.cookTimeMin,
    ovenTempF: args.ovenTempF !== undefined ? args.ovenTempF : parent.ovenTempF,
    panSize: args.panSize !== undefined ? args.panSize : parent.panSize,
    scalingNotes: args.scalingNotes !== undefined ? args.scalingNotes : parent.scalingNotes,
    altitudeEnabled: args.altitudeEnabled ?? parent.altitudeEnabled,
    altitudeTempF: args.altitudeTempF !== undefined ? args.altitudeTempF : parent.altitudeTempF,
    altitudeCookTimeNote:
      args.altitudeCookTimeNote !== undefined
        ? args.altitudeCookTimeNote
        : parent.altitudeCookTimeNote,
    altitudeNotes: args.altitudeNotes !== undefined ? args.altitudeNotes : parent.altitudeNotes,
    heroPhotoId: null,
    sourceUrl: parent.sourceUrl,
    authorName: ctx.authorName,
    ingredients:
      args.ingredients !== undefined
        ? mapMcpIngredients(args.ingredients)
        : parent.ingredients.map((ing, idx) => ({
            sortOrder: idx,
            sectionHeader: ing.sectionHeader,
            quantity: ing.quantity,
            quantityMax: ing.quantityMax,
            unit: ing.unit,
            weightGrams: ing.weightGrams,
            weightIsEstimated: ing.weightIsEstimated,
            name: ing.name,
            note: ing.note,
            badge: ing.badge,
            altitudeNote: ing.altitudeNote,
          })),
    steps:
      args.steps !== undefined
        ? mapMcpSteps(args.steps)
        : parent.steps.map((step, idx) => ({
            sortOrder: idx,
            sectionHeader: step.sectionHeader,
            body: step.body,
          })),
    tags: args.tags ?? parent.tags.map((t) => t.name),
    allergens: args.allergens ?? parent.allergens,
    allergensReviewed: args.allergensReviewed,
  })

  const rootRecipeId = created.parentRecipeId ?? parent.id
  return {
    ok: true as const,
    id: created.id,
    rootRecipeId,
    url: formatAppUrl(`/recipes/${rootRecipeId}?remix=${created.id}`, ctx.publicBaseUrl),
    title: created.title,
    remixLabel: created.remixLabel,
    remixNote: created.remixNote,
    createdBy: created.createdBy,
    ingredientCount: created.ingredients.length,
    stepCount: created.steps.length,
    tags: created.tags.map((t) => t.name),
    allergens: created.allergens,
  }
}

export function executeUpdateRecipe(
  args: z.infer<typeof UpdateRecipeInputSchema>,
  ctx: SharedToolContext,
) {
  const prior = getRecipeById(args.recipeId)
  if (!prior || prior.deletedAt) {
    return {
      ok: false as const,
      error: `Recipe "${args.recipeId}" was not found.`,
    }
  }

  const changedFields = Object.entries(args)
    .filter(([key, val]) => key !== 'recipeId' && key !== 'changeSummary' && val !== undefined)
    .map(([key]) => key)

  const updated = updateRecipe(prior.id, {
    parentRecipeId: prior.parentRecipeId,
    remixLabel: args.remixLabel !== undefined ? args.remixLabel : prior.remixLabel,
    remixNote: args.remixNote !== undefined ? args.remixNote : prior.remixNote,
    recipeType: args.recipeType ?? prior.recipeType,
    title: args.title ?? prior.title,
    description: args.description !== undefined ? args.description : prior.description,
    notes: args.notes !== undefined ? args.notes : prior.notes,
    servings: args.servings ?? prior.servings,
    servingsUnit: args.servingsUnit ?? prior.servingsUnit,
    prepTimeMin: args.prepTimeMin !== undefined ? args.prepTimeMin : prior.prepTimeMin,
    cookTimeMin: args.cookTimeMin !== undefined ? args.cookTimeMin : prior.cookTimeMin,
    ovenTempF: args.ovenTempF !== undefined ? args.ovenTempF : prior.ovenTempF,
    panSize: args.panSize !== undefined ? args.panSize : prior.panSize,
    scalingNotes: args.scalingNotes !== undefined ? args.scalingNotes : prior.scalingNotes,
    altitudeEnabled: args.altitudeEnabled ?? prior.altitudeEnabled,
    altitudeTempF: args.altitudeTempF !== undefined ? args.altitudeTempF : prior.altitudeTempF,
    altitudeCookTimeNote:
      args.altitudeCookTimeNote !== undefined
        ? args.altitudeCookTimeNote
        : prior.altitudeCookTimeNote,
    altitudeNotes: args.altitudeNotes !== undefined ? args.altitudeNotes : prior.altitudeNotes,
    heroPhotoId: prior.heroPhotoId,
    sourceUrl: args.sourceUrl !== undefined ? args.sourceUrl : prior.sourceUrl,
    authorName: ctx.authorName,
    ingredients:
      args.ingredients !== undefined
        ? mapMcpIngredients(args.ingredients)
        : prior.ingredients.map((ing, idx) => ({
            sortOrder: idx,
            sectionHeader: ing.sectionHeader,
            quantity: ing.quantity,
            quantityMax: ing.quantityMax,
            unit: ing.unit,
            weightGrams: ing.weightGrams,
            weightIsEstimated: ing.weightIsEstimated,
            name: ing.name,
            note: ing.note,
            badge: ing.badge,
            altitudeNote: ing.altitudeNote,
          })),
    steps:
      args.steps !== undefined
        ? mapMcpSteps(args.steps)
        : prior.steps.map((step, idx) => ({
            sortOrder: idx,
            sectionHeader: step.sectionHeader,
            body: step.body,
          })),
    tags: args.tags ?? prior.tags.map((t) => t.name),
    allergens: args.allergens ?? prior.allergens,
    allergensReviewed: args.allergensReviewed,
  })

  const rootRecipeId = updated.parentRecipeId ?? updated.id
  const relativeUrl = updated.parentRecipeId
    ? `/recipes/${rootRecipeId}?remix=${updated.id}`
    : `/recipes/${updated.id}`
  return {
    ok: true as const,
    id: updated.id,
    rootRecipeId,
    url: formatAppUrl(relativeUrl, ctx.publicBaseUrl),
    historyUrl: formatAppUrl(`/recipes/${updated.id}/history`, ctx.publicBaseUrl),
    title: updated.title,
    remixLabel: updated.remixLabel,
    updatedBy: updated.updatedBy,
    changedFields,
    changeSummary: args.changeSummary ?? null,
  }
}

export function executeAddComment(
  args: z.infer<typeof AddCommentInputSchema>,
  ctx: SharedToolContext,
) {
  const recipe = getRecipeById(args.recipeId)
  if (!recipe || recipe.deletedAt) {
    return {
      ok: false as const,
      error: `Recipe "${args.recipeId}" was not found.`,
    }
  }

  const saved = createComment({
    recipeId: recipe.id,
    authorName: ctx.authorName,
    body: args.body,
  })

  const rootRecipeId = recipe.parentRecipeId ?? recipe.id
  const relativeUrl = recipe.parentRecipeId
    ? `/recipes/${rootRecipeId}?remix=${recipe.id}`
    : `/recipes/${recipe.id}`
  return {
    ok: true as const,
    id: saved.id,
    recipeId: saved.recipeId,
    url: formatAppUrl(relativeUrl, ctx.publicBaseUrl),
    authorName: saved.authorName,
    body: saved.body,
    createdAt: saved.createdAt,
  }
}

export const GetKitchenContextInputSchema = z.object({})

export function executeGetKitchenContext(ctx: SharedToolContext) {
  const settings = getAppSettings()
  const library = getLibrarySnapshotForAi()
  return {
    authorName: ctx.authorName,
    publicBaseUrl: ctx.publicBaseUrl ?? null,
    defaultAltitudeFt: settings.defaultAltitudeFt,
    altitudeDefaultOn: settings.altitudeDefaultOn,
    dietaryRestrictions: ctx.dietaryRestrictions ?? {
      avoidAllergens: [],
      dietaryNotes: null,
    },
    library,
  }
}

export const MCP_CONTEXT_TOOLS = {
  get_kitchen_context: {
    title: 'Get Kitchen Context',
    description:
      'Return the family recipe book overview (recipe counts, existing lowercase hyphenated tags to reuse), home elevation for high-altitude baking, and the active user dietary profile.',
    inputSchema: GetKitchenContextInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    execute: async (_args: z.infer<typeof GetKitchenContextInputSchema>, ctx: SharedToolContext) =>
      executeGetKitchenContext(ctx),
  },
} as const

export const MCP_WRITE_TOOLS = {
  create_recipe: {
    title: 'Create Recipe',
    description:
      'Create a new food or drink recipe in the family recipe book. Store 1x base quantities (the app scales live), populate weightGrams for volume/weight ingredients (omit for count items like eggs/cans), reuse existing lowercase hyphenated tags from get_kitchen_context, include hidden allergens (e.g. butter->dairy, soy sauce->wheat/gluten/soy), and for drinks use recipeType="drink", unit="fl oz" (never bare "oz"), glassware/tools in panSize, and altitudeEnabled=false.',
    inputSchema: CreateRecipeInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof CreateRecipeInputSchema>, ctx: SharedToolContext) =>
      executeCreateRecipe(args, ctx),
  },
  create_remix: {
    title: 'Create Recipe Remix',
    description:
      'Add a new 1-level remix variation tab to an existing recipe (e.g. "Dairy-Free", "Brown Butter", "Spicy") while preserving the original untouched. Prefer this over update_recipe for distinct variations. Call get_recipe first if modifying ingredients or steps; omitted fields inherit from the parent recipe.',
    inputSchema: CreateRemixInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof CreateRemixInputSchema>, ctx: SharedToolContext) =>
      executeCreateRemix(args, ctx),
  },
  update_recipe: {
    title: 'Update Recipe',
    description:
      'Update an existing recipe or remix tab in place (for fixes, allergen tags, or improvements—use create_remix for distinct variations). Always call get_recipe first before replacing ingredients or steps, include ONLY changed fields plus a clear changeSummary for user approval, and note that a full pre-edit revision snapshot is automatically saved to history.',
    inputSchema: UpdateRecipeInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof UpdateRecipeInputSchema>, ctx: SharedToolContext) =>
      executeUpdateRecipe(args, ctx),
  },
  add_comment: {
    title: 'Add Cooking Note / Comment',
    description:
      'Post a family cooking note, tweak, or "I Made This" comment on a recipe or remix without modifying the recipe itself.',
    inputSchema: AddCommentInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    execute: async (args: z.infer<typeof AddCommentInputSchema>, ctx: SharedToolContext) =>
      executeAddComment(args, ctx),
  },
} as const
