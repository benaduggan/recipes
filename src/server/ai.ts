import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { generateObject, generateText, stepCountIs, streamText, tool, type ModelMessage } from 'ai'
import { z } from 'zod'
import {
  getAiModel,
  getOpenRouterApiKey,
  getOpenRouterBaseUrl,
  getPublicBaseUrl,
} from './env'
import {
  createFeedback,
  getRecipeFamilyBundle,
  listRecipes,
  type AiLibrarySnapshot,
} from './recipes'
import {
  AiExtractedRecipeSchema,
  AiRecipeEditProposalSchema,
  AiRemixProposalSchema,
  AllergenKeySchema,
  type AiExtractedRecipe,
  type AllergenKey,
  type LivePageContext,
} from '@/lib/types'
import {
  getAllergenShortLabel,
  lookupAllergenSwaps,
  normalizeAllergens,
} from '@/lib/allergens'
import { convertKitchenMeasurement } from '@/lib/converter'
import { formatIngredientForDisplay } from '@/lib/density'
import { formatMultiplier } from '@/lib/scaling'

function getOpenRouterModel() {
  const apiKey = getOpenRouterApiKey()
  if (!apiKey) {
    throw new Error(
      'OPENROUTER_API_KEY is not configured. Add it to your environment to enable AI features.',
    )
  }

  const baseURL = getOpenRouterBaseUrl()
  const openrouter = createOpenRouter({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
    headers: {
      'HTTP-Referer': getPublicBaseUrl() || 'https://github.com/benaduggan/recipes',
      'X-Title': 'Recipes',
    },
  })

  return openrouter.chat(getAiModel())
}

export async function extractRecipeWithAi(input: {
  text?: string
  urlContent?: { url: string; content: string; title: string | null }
  images?: Array<{ dataUrl: string }>
  existingTags: string[]
  altitudeFt: number
}): Promise<AiExtractedRecipe> {
  const model = getOpenRouterModel()

  const systemPrompt = `You are an expert culinary & bar editor extracting structured recipes for a warm Friends & Family Recipe Book.
Rules:
- Classify recipeType as "drink" for cocktails, mocktails, smoothies, punches, coffee/tea, or other beverages; otherwise "food".
- Parse every ingredient into structured quantity (number or null), quantityMax (for ranges like 1-2), unit (normalized like "cup", "tbsp", "tsp", "fl oz", "oz", "can", "box", or null for count items like eggs), name (ingredient name only), and note (prep like "melted", "drained", "finely chopped").
- For drink recipes, ALWAYS use "fl oz" (not bare "oz") for liquid ounce measurements, put glassware & bar tools (e.g. "Rocks glass · cocktail shaker") in panSize, set ovenTempF=null and altitudeEnabled=false, and put spirit swaps, riffs, or garnish variations into the notes field rather than numbered steps.
- Populate weightGrams (1x base weight in grams) for volume-based and weight-based ingredients using standard densities (e.g. 1 cup AP flour = 120g, 1 cup sugar = 200g, 1 cup butter = 227g, 1 fl oz bourbon ≈ 28g, 1 fl oz juice ≈ 31g). Leave weightGrams null for pure count items like eggs, garnishes, or canned goods where weight isn't helpful.
- Keep instruction steps crisp, scannable, and faithful to the source. Put optional variations, swaps, or serving tips in notes.
- Suggest 3-6 concise lowercase hyphenated tags, strongly preferring matching tags from this existing library list when relevant: ${input.existingTags.length > 0 ? input.existingTags.join(', ') : '(none yet)'}.
- Populate \`allergens\` using ONLY these canonical keys when applicable: peanuts, tree-nuts, dairy, eggs, wheat, gluten, soy, fish, shellfish, sesame, chicken. Include hidden sources (e.g. butter/cream/cheese -> dairy; soy sauce -> wheat, gluten, soy; Worcestershire -> fish; oyster sauce -> shellfish; tahini -> sesame; chicken broth/stock/bouillon -> chicken; Jiffy cornbread mix -> wheat, gluten).
- If a food recipe involves baking, leavening, custards, or high-altitude sensitivity, set altitudeEnabled=true and provide thoughtful adjustments for ${input.altitudeFt.toLocaleString()} ft elevation (altitudeTempF, altitudeCookTimeNote, altitudeNotes, and per-ingredient altitudeNote where relevant). Otherwise set altitudeEnabled=false.`

  const userParts: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; image: string }
  > = []

  if (input.urlContent) {
    userParts.push({
      type: 'text',
      text: `Extract the recipe from this webpage (${input.urlContent.url}):\n\n${input.urlContent.content}`,
    })
  } else if (input.text) {
    userParts.push({
      type: 'text',
      text: `Extract the recipe from this text:\n\n${input.text}`,
    })
  } else if (input.images && input.images.length > 0) {
    userParts.push({
      type: 'text',
      text: 'Transcribe and extract the complete structured recipe from the attached photo(s). Read handwritten or printed text carefully.',
    })
  }

  if (input.images && input.images.length > 0) {
    for (const img of input.images.slice(0, 4)) {
      userParts.push({
        type: 'image',
        image: img.dataUrl,
      })
    }
  }

  const result = await generateObject({
    model,
    schema: AiExtractedRecipeSchema,
    system: systemPrompt,
    messages: [{ role: 'user', content: userParts }],
  })

  return result.object
}

const WeightEstimateResultSchema = z.object({
  estimates: z.array(
    z.object({
      index: z.number().int(),
      weightGrams: z
        .number()
        .positive()
        .nullable()
        .describe('Estimated 1x base weight in grams, or null if count-based / not applicable'),
    }),
  ),
})

export async function estimateWeightsWithAi(
  ingredientRows: Array<{
    quantity: number | null
    unit: string | null
    name: string
    note: string | null
  }>,
): Promise<Array<{ index: number; weightGrams: number | null }>> {
  const model = getOpenRouterModel()

  const listText = ingredientRows
    .map(
      (ing, index) =>
        `${index}: ${[ing.quantity, ing.unit, ing.name, ing.note ? `(${ing.note})` : ''].filter((v) => v != null && v !== '').join(' ')}`,
    )
    .join('\n')

  const result = await generateObject({
    model,
    schema: WeightEstimateResultSchema,
    system:
      'You are a precision baking & culinary weight converter. Estimate accurate 1x weights in grams for volume-measured ingredients (e.g. cups, tbsp, tsp, sticks, oz, lb). Return null for count-only items (like eggs, cans, bay leaves, pinches) where gram weights are not helpful.',
    prompt: `Estimate 1x weight in grams for each ingredient index:\n\n${listText}`,
  })

  return result.object.estimates
}

const HighAltitudeSuggestionSchema = z.object({
  altitudeTempF: z
    .number()
    .int()
    .nullable()
    .describe('Recommended oven temperature in °F at the target elevation, or null if stovetop/no oven'),
  altitudeCookTimeNote: z
    .string()
    .nullable()
    .describe('Concise adjusted cook/bake time guidance'),
  altitudeNotes: z
    .string()
    .describe('Practical, concise high-altitude cooking/baking guidance for this recipe'),
  ingredientAdjustments: z.array(
    z.object({
      index: z.number().int(),
      altitudeNote: z
        .string()
        .nullable()
        .describe('Short inline adjustment for this specific ingredient, or null if unchanged'),
    }),
  ),
})

export type HighAltitudeSuggestion = z.infer<typeof HighAltitudeSuggestionSchema>

export async function suggestHighAltitudeWithAi(input: {
  title: string
  ovenTempF: number | null
  cookTimeMin: number | null
  panSize: string | null
  altitudeFt: number
  ingredients: Array<{
    quantity: number | null
    unit: string | null
    name: string
    note: string | null
  }>
  steps: string[]
}): Promise<HighAltitudeSuggestion> {
  const model = getOpenRouterModel()

  const ingList = input.ingredients
    .map(
      (ing, index) =>
        `${index}: ${[ing.quantity, ing.unit, ing.name, ing.note ? `(${ing.note})` : ''].filter((v) => v != null && v !== '').join(' ')}`,
    )
    .join('\n')

  const prompt = `Recipe: ${input.title}
Target Elevation: ${input.altitudeFt.toLocaleString()} ft
Base Oven Temp: ${input.ovenTempF ? `${input.ovenTempF}°F` : 'N/A'}
Base Cook Time: ${input.cookTimeMin ? `${input.cookTimeMin} min` : 'N/A'}
Pan Size: ${input.panSize || 'N/A'}

Ingredients:
${ingList}

Steps:
${input.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`

  const result = await generateObject({
    model,
    schema: HighAltitudeSuggestionSchema,
    system: `You are a Colorado State University Extension–level high-altitude baking and cooking specialist. Provide accurate, practical adjustments for ${input.altitudeFt.toLocaleString()} ft elevation (adjusting oven temp, bake time, leaveners, liquid, sugar/flour balance, boiling times as appropriate). Only add ingredientAdjustments on ingredients that actually change.`,
    prompt,
  })

  return result.object
}

export interface KitchenAssistantGlobalContext {
  authorName: string
  currentDate: string
  defaultAltitudeFt: number
  altitudeDefaultOn: boolean
  library: AiLibrarySnapshot
  currentPath?: string | null
  dietaryRestrictions?: {
    avoidAllergens: AllergenKey[]
    dietaryNotes: string | null
  }
}

function describePageContextForLog(
  pageContext: LivePageContext | null,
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

export function buildKitchenAssistantSystemPrompt(
  context: LivePageContext | null,
  globalContext: KitchenAssistantGlobalContext,
): string {
  const {
    authorName,
    currentDate,
    defaultAltitudeFt,
    altitudeDefaultOn,
    library,
    currentPath,
    dietaryRestrictions,
  } = globalContext

  const avoidList = normalizeAllergens(dietaryRestrictions?.avoidAllergens ?? [])
  const dietaryNotes = dietaryRestrictions?.dietaryNotes?.trim() || null
  const dietaryLine =
    avoidList.length > 0 || dietaryNotes
      ? [
          avoidList.length > 0 ? `Avoid: ${avoidList.map(getAllergenShortLabel).join(', ')}` : null,
          dietaryNotes ? `Notes: "${dietaryNotes}"` : null,
        ]
          .filter(Boolean)
          .join(' | ')
      : '(none set)'

  const baseTone = `You are "Sue", the friendly, practical AI sous-chef built into a private Friends & Family Recipe Book called "Recipes".
Keep answers concise, warm, actionable, and tailored to someone actively cooking in their kitchen on a phone or tablet.
Format responses in clean Markdown (short paragraphs, bullet lists, bold key temperatures/amounts). Avoid long preambles.
When referencing a recipe from the family book, link it using Markdown like [Recipe Title](/recipes/<recipeId>) so the user can tap right to it.

GLOBAL KITCHEN CONTEXT:
- Talking to: ${authorName}
- User dietary profile: ${dietaryLine}
- Today's date: ${currentDate}
- Home elevation: ${defaultAltitudeFt.toLocaleString()} ft (High-Altitude mode defaults ${altitudeDefaultOn ? 'ON' : 'OFF'} on recipe cards)
- Family book overview: ${library.totalRecipes} recipes (${library.foodCount} food, ${library.drinkCount} drinks, ${library.remixCount} saved remixes)
- Existing tags in book: ${library.tags.length > 0 ? library.tags.join(', ') : '(none yet)'}
- Current route: ${
    currentPath ||
    (context?.kind === 'recipe'
      ? context.remixLabel
        ? `/recipes/${context.rootRecipeId}?remix=${context.recipeId}`
        : `/recipes/${context.rootRecipeId}`
      : '/')
  }

ABOUT THIS APP (capabilities & known gaps):
- Supported features: live batch scaling (0.5x–4x or custom), measurement toggles (Volume / Grams / Oz / mL / Spoons), per-recipe High-Altitude mode, 1-level recipe remixes (tabs on a recipe card), shared family kitchen notes/comments with photos, AI recipe import from pasted text or cookbook photos, Quick Measurement Converter, public share links, revision history, Trash/restore, and SQLite backups in Settings.
- Known current gap: "Import from URL" is not enabled yet (marked coming soon — users can paste text or upload photos instead).
- If someone asks how to do something the app already supports, briefly point them to that control. If they want a feature the app doesn't have, hit a bug, or want to request a recipe to be added to the family book, log it with \`submit_feedback\`.

TOOLS AVAILABLE:
- \`search_recipes\`: Search the family recipe book by keywords (title, ingredients, steps, notes), food/drink type, tags, or \`excludeAllergens\`. Always call this before claiming we do or don't have a recipe, or when suggesting pairings from our book.
- \`get_recipe\`: Fetch a recipe's complete ingredients, steps, notes, tagged allergens, sibling remixes, and recent family comments by ID.
- \`check_allergens_and_swaps\`: Audit ingredients for hidden allergens and look up culinary swap guidance (baking chemistry, ratios, and hidden-source watchouts). Use this whenever someone asks about allergens, dietary restrictions, or ingredient substitutions.
- \`convert_measurement\`: Exact volume, weight, volume↔weight (using the app's pantry density table), and °F/°C oven temperature conversions. Prefer this tool over mental math whenever someone asks for a unit conversion.
- \`submit_feedback\`: Logs an app feature request, bug report, UX suggestion, or recipe request to the database so it appears in Settings for review. ONLY call when the user is giving feedback about the app or requesting a recipe/feature to be added—never for normal recipe Q&A or recipe remixes.

ALLERGEN & INGREDIENT SWAP SKILL:
- Proactively respect the user's dietary profile when recommending recipes (pass \`excludeAllergens\` to \`search_recipes\` when appropriate) and gently flag any conflicting or hidden allergens in a recipe they are viewing.
- Call \`check_allergens_and_swaps\` when reviewing a dish for allergens or suggesting substitutions so recommendations match culinary function (e.g. egg as binder vs leavener vs foam; butter in creaming vs sautéing; 1:1 GF flour + xanthan vs starch thickener; broth/stock swaps).
- Be transparent about texture or flavor trade-offs, call out common hidden sources (broths, Worcestershire, soy sauce, oyster sauce, boxed mixes, butter-basted pans), and include a brief practical reminder to verify packaged labels and cross-contact for severe allergies or celiac.`

  if (context?.kind === 'recipe') {
    const isDrink = context.recipeType === 'drink'
    const modeLabel =
      context.measureMode === 'grams'
        ? 'Weight (grams)'
        : context.measureMode === 'ounces'
          ? 'Weight (ounces)'
          : context.measureMode === 'ml'
            ? 'Metric Volume (mL)'
            : context.measureMode === 'spoons'
              ? 'Kitchen Spoons (tbsp/tsp)'
              : isDrink
                ? 'Fluid Ounces / Volume'
                : 'Volume'
    const activeTemp =
      context.highAltitude && context.altitudeTempF
        ? `${context.altitudeTempF}°F (High Altitude; base ${context.ovenTempF ?? 'N/A'}°F)`
        : context.ovenTempF
          ? `${context.ovenTempF}°F`
          : 'N/A'

    const ingText = context.ingredients
      .map((ing) => {
        const parts = [ing.display, ing.note ? `(${ing.note})` : ''].filter(Boolean).join(' ')
        const alt =
          !isDrink && context.highAltitude && ing.altitudeNote
            ? ` [High Altitude: ${ing.altitudeNote}]`
            : ''
        return `- ${parts}${alt}`
      })
      .join('\n')

    const stepsText = context.steps
      .map((s) => `${s.number}. ${s.sectionHeader ? `[${s.sectionHeader}] ` : ''}${s.body}`)
      .join('\n')

    const commentsText =
      context.recentComments.length > 0
        ? context.recentComments
            .slice(-6)
            .map((c) => `- ${c.authorName}: "${c.body}"`)
            .join('\n')
        : '(No family notes yet)'

    const remixesText =
      context.remixes && context.remixes.length > 0
        ? [
            `- Original (id: ${context.rootRecipeId})${context.recipeId === context.rootRecipeId ? ' [currently viewing]' : ''}`,
            ...context.remixes.map(
              (r) =>
                `- Remix: ${r.remixLabel} (id: ${r.id})${r.id === context.recipeId ? ' [currently viewing]' : ''}${r.remixNote ? ` — ${r.remixNote}` : ''}`,
            ),
          ].join('\n')
        : '(None yet)'

    const contextHeader = context.remixLabel
      ? `CURRENT LIVE RECIPE CONTEXT — VIEWING REMIX "${context.remixLabel}" OF "${context.title}" (the ingredients, instructions, and notes below are for this remix; call \`get_recipe\` with recipeId "${context.rootRecipeId}" if you need to compare against the original):`
      : `CURRENT LIVE RECIPE CONTEXT (always respect the user's active scaling, units, and settings):`

    const metaLines = [
      `- Type: ${isDrink ? 'Drink / Cocktail' : 'Food'}`,
      `- Title: ${context.title} (rootId: ${context.rootRecipeId}, activeId: ${context.recipeId})`,
      ...(context.remixLabel ? [`- Active Remix Tab: ${context.remixLabel}`] : []),
      ...(context.remixNote ? [`- Remix Twist / Why: ${context.remixNote}`] : []),
      `- Base Yield: ${context.baseServings} ${context.servingsUnit}`,
      `- Active Batch Multiplier: ${formatMultiplier(context.multiplier)} (scaled yield: ${Number((context.baseServings * context.multiplier).toFixed(2))} ${context.servingsUnit})`,
      `- Active Measurement Display: ${modeLabel}`,
      ...(isDrink
        ? [
            `- Prep Time: ${context.prepTimeMin ?? '?'} min`,
            `- Glassware / Equipment: ${context.panSize ?? 'Not specified'}`,
          ]
        : [
            `- High Altitude Mode: ${context.highAltitude ? `ON (${context.altitudeFt.toLocaleString()} ft)` : `OFF (home elevation is ${context.altitudeFt.toLocaleString()} ft)`}`,
            `- Oven Temp: ${activeTemp}`,
            `- Prep / Cook Time: ${context.prepTimeMin ?? '?'} min prep / ${context.highAltitude && context.altitudeCookTimeNote ? context.altitudeCookTimeNote : context.cookTimeMin ? `${context.cookTimeMin} min` : '?'}`,
            `- Pan / Cookware: ${context.panSize ?? 'Not specified'}`,
          ]),
      ...(context.scalingNotes ? [`- Scaling Notes: ${context.scalingNotes}`] : []),
      ...(!isDrink && context.altitudeNotes
        ? [`- High-Altitude Notes: ${context.altitudeNotes}`]
        : []),
      `- Tagged Allergens: ${
        context.allergens.length > 0
          ? context.allergens.map(getAllergenShortLabel).join(', ')
          : '(none tagged)'
      }${context.allergensReviewed ? '' : ' [not yet reviewed]'}`,
    ].join('\n')

    return `${baseTone}

${contextHeader}
${metaLines}

RECIPE VERSIONS / REMIX TABS:
${remixesText}

SCALED INGREDIENTS${context.remixLabel ? ` (${context.remixLabel} remix)` : ''} (as currently shown on screen):
${ingText}

INSTRUCTIONS${context.remixLabel ? ` (${context.remixLabel} remix)` : ''}:
${stepsText}
${context.notes ? `\nNOTES & VARIATIONS:\n${context.notes}` : ''}

RECENT FAMILY COMMENTS & TWEAKS:
${commentsText}

EDIT VS REMIX TOOL GUIDANCE:
- \`propose_edit\`: Prepares a diffed, approval-gated patch to update the *currently viewed* recipe or remix tab in place (saved automatically with revision history). ONLY call \`propose_edit\` when the user explicitly asks to update, fix, or modify this recipe (e.g., updating allergen tags, fixing a typo, adding a missing ingredient, tweaking notes). Include ONLY the fields you are changing plus a crisp \`changeSummary\`—untouched fields stay preserved.
- \`propose_remix\`: Prepares a structured remix draft card to save as a *new* variant tab preserving the original (e.g., a Dairy-Free or Gluten-Free adaptation). ONLY call \`propose_remix\` when the user explicitly asks to create, save, or draft a remix (or confirms they want to turn discussed tweaks into a new remix). Always include the COMPLETE 1x base ingredient list, COMPLETE steps, updated \`allergens\`, a short catchy \`remixLabel\`, and a clear \`remixNote\`.
- Never call \`propose_edit\` or \`propose_remix\` unprompted during normal Q&A.`
  }

  return `${baseTone}

CURRENT PAGE: Home / Recipe Library.
Use \`search_recipes\` and \`get_recipe\` to look up dishes and drinks from the family book, suggest pairings, answer cooking questions, or use \`submit_feedback\` when someone wants to request a recipe or suggest an app improvement.`
}

export function createKitchenAssistantTools(input: {
  pageContext: LivePageContext | null
  globalContext: KitchenAssistantGlobalContext
}) {
  const baseTools = {
    search_recipes: tool({
      description:
        'Search the family recipe book by keyword (matches titles, ingredients, steps, notes, and tags), optional food/drink filter, tags, and/or excluded allergens.',
      inputSchema: z.object({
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
          .describe('Allergen keys to exclude (recipes containing any of these are omitted unless a safe remix matches)'),
        limit: z.number().int().min(1).max(20).optional().default(10),
      }),
      execute: async ({ query, recipeType, tags, excludeAllergens, limit }) => {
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
      },
    }),

    get_recipe: tool({
      description:
        'Fetch full details for a specific recipe by ID (ingredients, instructions, notes, allergens, sibling remix tabs, and recent family comments).',
      inputSchema: z.object({
        recipeId: z.string().trim().min(1).describe('The recipe ID from search_recipes or context'),
        remixId: z
          .string()
          .trim()
          .optional()
          .describe('Optional remix ID to view a specific remix tab'),
      }),
      execute: async ({ recipeId, remixId }) => {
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
      },
    }),

    check_allergens_and_swaps: tool({
      description:
        'Audit ingredients for hidden allergens and return culinary swap guidance (baking chemistry, ratios, and hidden-source watchouts) for specific allergens.',
      inputSchema: z.object({
        allergens: z
          .array(AllergenKeySchema)
          .optional()
          .describe('Allergen keys to get swap guidance for (defaults to user profile or detected allergens)'),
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
      }),
      execute: async ({ allergens, recipeId, ingredients: rawIngredients, context }) => {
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
        } else if (input.pageContext?.kind === 'recipe') {
          resolvedIngredients = input.pageContext.ingredients.map((i) => ({
            name: i.name,
            note: i.note,
          }))
          taggedAllergens = input.pageContext.allergens
        }

        const profileAvoid = input.globalContext.dietaryRestrictions?.avoidAllergens ?? []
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
              (input.pageContext?.kind === 'recipe' && input.pageContext.recipeType === 'drink'
                ? 'drink'
                : 'general'),
          }),
        }
      },
    }),

    convert_measurement: tool({
      description:
        'Convert kitchen volumes (tsp, tbsp, fl_oz, cup, pint, quart, ml, l, stick), weights (g, kg, oz, lb), volume↔weight using the app pantry density table, or oven temperatures (F ↔ C with convection).',
      inputSchema: z.object({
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
      }),
      execute: async ({ amount, fromUnit, ingredient }) =>
        convertKitchenMeasurement({ amount, fromUnit, ingredient }),
    }),

    submit_feedback: tool({
      description:
        'Log app feedback, a bug report, a UX suggestion, a feature request, or a recipe request into the database so it can be reviewed in Kitchen Settings.',
      inputSchema: z.object({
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
          .describe('Clear details from the conversation so whoever reviews Settings understands the context'),
      }),
      execute: async ({ category, summary, details }) => {
        const saved = createFeedback({
          category,
          summary,
          details,
          submittedBy: input.globalContext.authorName,
          pageContext: describePageContextForLog(input.pageContext, input.globalContext.currentPath),
        })
        return {
          ok: true as const,
          id: saved.id,
          category: saved.category,
          summary: saved.summary,
          submittedBy: saved.submittedBy,
        }
      },
    }),
  }

  if (input.pageContext?.kind === 'recipe') {
    return {
      ...baseTools,
      propose_edit: tool({
        description:
          'Propose an in-place edit to the currently viewed recipe or remix tab for the user to review as a diff and approve before saving. ONLY call when the user explicitly asks to update, fix, or edit this recipe (such as fixing a step, updating allergen tags, or adding a note). Include ONLY changed fields plus changeSummary.',
        inputSchema: AiRecipeEditProposalSchema,
        execute: async (proposal) => {
          const changedFields = Object.entries(proposal)
            .filter(([key, val]) => key !== 'changeSummary' && val !== undefined)
            .map(([key]) => key)
          return {
            status: 'draft_ready' as const,
            changeSummary: proposal.changeSummary,
            changedFields,
          }
        },
      }),
      propose_remix: tool({
        description:
          'Propose a new recipe remix tab based on the conversation for the user to review and approve before saving. ONLY call when the user explicitly asks to create/save a remix or approves turning discussed tweaks into a remix. Must contain the full 1x ingredient list and all steps.',
        inputSchema: AiRemixProposalSchema,
        execute: async (proposal) => ({
          status: 'draft_ready' as const,
          remixLabel: proposal.remixLabel,
          remixNote: proposal.remixNote,
          ingredientCount: proposal.ingredients.length,
          stepCount: proposal.steps.length,
        }),
      }),
    }
  }

  return baseTools
}

export function streamKitchenAssistant(input: {
  messages: ModelMessage[]
  pageContext: LivePageContext | null
  globalContext: KitchenAssistantGlobalContext
  tools?: ReturnType<typeof createKitchenAssistantTools>
}) {
  const model = getOpenRouterModel()
  const system = buildKitchenAssistantSystemPrompt(input.pageContext, input.globalContext)
  const tools =
    input.tools ??
    createKitchenAssistantTools({
      pageContext: input.pageContext,
      globalContext: input.globalContext,
    })

  return streamText({
    model,
    system,
    messages: input.messages.slice(-30),
    tools,
    stopWhen: stepCountIs(5),
  })
}

export function cleanGeneratedChatTitle(raw: string): string {
  const firstLine = (raw.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '').trim()
  return firstLine
    .replace(/^#+\s*/, '')
    .replace(/[*_`]+/g, '')
    .trim()
    .replace(/^title:\s*/i, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
}

export async function generateChatTitleWithAi(input: {
  messages: Array<{ role: 'user' | 'assistant'; text: string }>
  recipeTitle?: string | null
}): Promise<string> {
  const model = getOpenRouterModel()
  const transcript = input.messages
    .slice(0, 6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Sue'}: ${m.text.slice(0, 400)}`)
    .join('\n')

  const contextLine = input.recipeTitle
    ? `Active recipe context: ${input.recipeTitle}\n\n`
    : ''

  const result = await generateText({
    model,
    system:
      'Generate a concise, scannable 3 to 6 word title summarizing this kitchen assistant chat. Return ONLY the plain title text — no quotes, no markdown, no emojis, no trailing period, under 60 characters.',
    prompt: `${contextLine}Conversation:\n${transcript}`,
  })

  return cleanGeneratedChatTitle(result.text)
}
