import { z } from 'zod'
import { lookupAllergenSwaps } from '@/lib/allergens'
import { convertKitchenMeasurement } from '@/lib/converter'
import { formatIngredientForDisplay } from '@/lib/density'
import { AllergenKeySchema, type AllergenKey, type LivePageContext } from '@/lib/types'
import { createFeedback, getRecipeFamilyBundle, listRecipes } from './recipes'

export interface SharedToolContext {
  authorName: string
  pageContext?: LivePageContext | null
  currentPath?: string | null
  pageContextLabel?: string
  dietaryRestrictions?: {
    avoidAllergens: AllergenKey[]
    dietaryNotes: string | null
  }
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

export function executeSearchRecipes(args: z.infer<typeof SearchRecipesInputSchema>) {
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
      url: `/recipes/${r.id}`,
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

export function executeGetRecipe(args: z.infer<typeof GetRecipeInputSchema>) {
  const { recipeId, remixId } = args
  const bundle = getRecipeFamilyBundle(recipeId, remixId)
  if (!bundle) {
    return { found: false as const, error: `Recipe "${recipeId}" was not found.` }
  }

  const r = bundle.activeRecipe
  return {
    found: true as const,
    id: r.id,
    rootRecipeId: bundle.rootRecipe.id,
    url:
      r.id === bundle.rootRecipe.id
        ? `/recipes/${bundle.rootRecipe.id}`
        : `/recipes/${bundle.rootRecipe.id}?remix=${r.id}`,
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
    execute: async (args: z.infer<typeof SearchRecipesInputSchema>) =>
      executeSearchRecipes(args),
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
    execute: async (args: z.infer<typeof GetRecipeInputSchema>) => executeGetRecipe(args),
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
