import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { generateObject, streamText, type ModelMessage } from 'ai'
import { z } from 'zod'
import {
  getAiModel,
  getOpenRouterApiKey,
  getOpenRouterBaseUrl,
  getPublicBaseUrl,
} from './env'
import {
  AiExtractedRecipeSchema,
  type AiExtractedRecipe,
  type LivePageContext,
} from '@/lib/types'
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

export function buildKitchenAssistantSystemPrompt(context: LivePageContext): string {
  const baseTone = `You are "Chef", the friendly, practical AI sous-chef built into a private Friends & Family Recipe Book.
Keep answers concise, warm, actionable, and tailored to someone actively cooking in their kitchen on a phone or tablet. Use clean bullet points when listing steps or substitutions. Avoid long preambles.`

  if (context.kind === 'recipe') {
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

    const metaLines = [
      `- Type: ${isDrink ? 'Drink / Cocktail' : 'Food'}`,
      `- Title: ${context.title}`,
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
    ].join('\n')

    return `${baseTone}

CURRENT LIVE RECIPE CONTEXT (always respect the user's active scaling, units, and settings):
${metaLines}

SCALED INGREDIENTS (as currently shown on screen):
${ingText}

INSTRUCTIONS:
${stepsText}
${context.notes ? `\nNOTES & VARIATIONS:\n${context.notes}` : ''}

RECENT FAMILY COMMENTS & TWEAKS:
${commentsText}`
  }

  // Home / Search page context
  const indexLines =
    context.recipes.length > 0
      ? context.recipes
          .map(
            (r) =>
              `- [${r.recipeType === 'drink' ? 'Drink' : 'Food'}] ${r.title} [tags: ${r.tags.join(', ') || 'none'}] — ingredients: ${r.keyIngredients.join(', ')}`,
          )
          .join('\n')
      : '(The recipe book is currently empty.)'

  return `${baseTone}

CURRENT PAGE: Home / Recipe Library Search (home elevation: ${context.altitudeFt.toLocaleString()} ft).
Help the user pick recipes from their family book, answer "what can I make with X?", suggest pairings, or answer general cooking questions.

FAMILY RECIPE LIBRARY INDEX:
${indexLines}`
}

export function streamKitchenAssistant(input: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  pageContext: LivePageContext
}) {
  const model = getOpenRouterModel()
  const system = buildKitchenAssistantSystemPrompt(input.pageContext)

  const modelMessages: ModelMessage[] = input.messages.slice(-30).map((m) => ({
    role: m.role,
    content: m.content,
  }))

  return streamText({
    model,
    system,
    messages: modelMessages,
  })
}
