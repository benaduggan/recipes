import crypto from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { getAllergenShortLabel, normalizeAllergens } from '@/lib/allergens'
import { getMcpApiKey, getPublicBaseUrl } from './env'
import { resolveAuthorName, resolveUserKey } from './identity'
import { getAppSettings, getLibrarySnapshotForAi, getUserProfile } from './recipes'
import {
  MCP_CONTEXT_TOOLS,
  MCP_WRITE_TOOLS,
  SHARED_KITCHEN_TOOLS,
  type SharedToolContext,
} from './tools'

export type McpAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string }

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest()
}

export function verifyMcpBearerToken(headers: Headers): McpAuthResult {
  const configuredKey = getMcpApiKey()
  if (!configuredKey) {
    return {
      ok: false,
      status: 503,
      error: 'MCP_API_KEY is not configured. Add it to your environment to enable the MCP endpoint.',
    }
  }

  const authHeader = (headers.get('authorization') || '').trim()
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const provided = match?.[1]?.trim()

  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: 'Missing Bearer token in Authorization header.',
    }
  }

  const valid = crypto.timingSafeEqual(sha256(provided), sha256(configuredKey))
  if (!valid) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid MCP Bearer token.',
    }
  }

  return { ok: true }
}

export function resolveMcpToolContext(headers: Headers): SharedToolContext {
  const rawMcpUser = (headers.get('x-mcp-user') || '').trim().slice(0, 80) || undefined
  const authorName = resolveAuthorName(headers, rawMcpUser ?? 'MCP Client')
  const userKey = resolveUserKey(headers, rawMcpUser)
  const serverProfile = getUserProfile(userKey)

  return {
    authorName,
    pageContext: null,
    currentPath: '/api/mcp',
    pageContextLabel: 'MCP (/api/mcp)',
    publicBaseUrl: getPublicBaseUrl() || undefined,
    dietaryRestrictions:
      serverProfile.updatedAt !== null
        ? {
            avoidAllergens: serverProfile.avoidAllergens,
            dietaryNotes: serverProfile.dietaryNotes,
          }
        : undefined,
  }
}

export function buildMcpServerInstructions(ctx: SharedToolContext): string {
  const settings = getAppSettings()
  const library = getLibrarySnapshotForAi()
  const avoidList = normalizeAllergens(ctx.dietaryRestrictions?.avoidAllergens ?? [])
  const dietaryNotes = ctx.dietaryRestrictions?.dietaryNotes?.trim() || null
  const dietaryLine =
    avoidList.length > 0 || dietaryNotes
      ? [
          avoidList.length > 0 ? `Avoid: ${avoidList.map(getAllergenShortLabel).join(', ')}` : null,
          dietaryNotes ? `Notes: "${dietaryNotes}"` : null,
        ]
          .filter(Boolean)
          .join(' | ')
      : '(none set)'

  return `This MCP server connects to a private Friends & Family Recipe Book ("Recipes") supporting food and drink/cocktail recipes, live batch scaling, weight/volume switching, 1-level recipe remixes, high-altitude adjustments, allergen auditing, and family cooking notes.

LIVE KITCHEN CONTEXT:
- Active user: ${ctx.authorName}
- User dietary profile: ${dietaryLine}
- Home elevation: ${settings.defaultAltitudeFt.toLocaleString()} ft (High-Altitude mode defaults ${settings.altitudeDefaultOn ? 'ON' : 'OFF'})
- Library: ${library.totalRecipes} recipes (${library.foodCount} food, ${library.drinkCount} drinks, ${library.remixCount} saved remixes)
- Existing tags (prefer reusing these): ${library.tags.length > 0 ? library.tags.join(', ') : '(none yet)'}${ctx.publicBaseUrl ? `\n- App URL: ${ctx.publicBaseUrl} (link recipes using the \`url\` returned by tools)` : ''}

WORKFLOW & TOOL CHOICE:
- Always call \`search_recipes\` before claiming the book does or doesn't have a recipe, and respect the user's dietary profile (pass \`excludeAllergens\` when appropriate).
- Use \`get_kitchen_context\` if you need to refresh existing tags, home elevation, or the user's dietary profile mid-conversation.
- Use \`update_recipe\` for fixes, allergen tags, or improvements to an existing recipe/remix. Always call \`get_recipe\` first before replacing \`ingredients\` or \`steps\`, pass ONLY changed fields plus a clear \`changeSummary\` for user approval (a pre-edit revision snapshot is saved automatically).
- Use \`create_remix\` for distinct variations (e.g. "Dairy-Free", "Brown Butter", "Spicy Rye Twist") so the original recipe stays untouched.
- Use \`add_comment\` for cooking notes, tweaks, or "I Made This" reports without altering the recipe.
- Use \`submit_feedback\` only for app bug reports, feature requests, UX suggestions, or recipe requests to add later—not for normal recipe Q&A.

DATA CONVENTIONS (for create_recipe / create_remix / update_recipe):
- Ingredients: Store 1x base quantities (the app scales live). Populate \`weightGrams\` (1x base weight in grams) for volume/weight ingredients when helpful; omit/null for count items like eggs or cans.
- Drinks: Set \`recipeType: "drink"\`, ALWAYS use \`"fl oz"\` (not bare \`"oz"\`) for liquid ounces, put glassware & bar tools in \`panSize\`, set \`ovenTempF: null\` and \`altitudeEnabled: false\`, and put spirit swaps/riffs in \`notes\`.
- Tags: Use 3-6 concise lowercase hyphenated tags, strongly preferring existing tags listed above.
- Allergens: Use only canonical keys (\`peanuts\`, \`tree-nuts\`, \`dairy\`, \`eggs\`, \`wheat\`, \`gluten\`, \`soy\`, \`fish\`, \`shellfish\`, \`sesame\`, \`chicken\`), including hidden sources (butter/cream/cheese -> dairy; soy sauce -> wheat, gluten, soy; Worcestershire -> fish; oyster sauce -> shellfish; tahini -> sesame; chicken broth/stock -> chicken).
- High Altitude: Set \`altitudeEnabled: true\` with adjustments for ${settings.defaultAltitudeFt.toLocaleString()} ft only on baking, leavened, custard, or altitude-sensitive food recipes.`
}

function toToolTextResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  }
}

export function createRecipesMcpServer(ctx: SharedToolContext): McpServer {
  const server = new McpServer(
    {
      name: 'friends-family-recipes',
      version: '1.0.0',
    },
    {
      instructions: buildMcpServerInstructions(ctx),
    },
  )

  server.registerTool(
    'get_kitchen_context',
    {
      title: MCP_CONTEXT_TOOLS.get_kitchen_context.title,
      description: MCP_CONTEXT_TOOLS.get_kitchen_context.description,
      inputSchema: MCP_CONTEXT_TOOLS.get_kitchen_context.inputSchema,
      annotations: MCP_CONTEXT_TOOLS.get_kitchen_context.annotations,
    },
    async (args) => toToolTextResult(await MCP_CONTEXT_TOOLS.get_kitchen_context.execute(args, ctx)),
  )

  server.registerTool(
    'search_recipes',
    {
      title: SHARED_KITCHEN_TOOLS.search_recipes.title,
      description: SHARED_KITCHEN_TOOLS.search_recipes.description,
      inputSchema: SHARED_KITCHEN_TOOLS.search_recipes.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.search_recipes.annotations,
    },
    async (args) => toToolTextResult(await SHARED_KITCHEN_TOOLS.search_recipes.execute(args, ctx)),
  )

  server.registerTool(
    'get_recipe',
    {
      title: SHARED_KITCHEN_TOOLS.get_recipe.title,
      description: SHARED_KITCHEN_TOOLS.get_recipe.description,
      inputSchema: SHARED_KITCHEN_TOOLS.get_recipe.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.get_recipe.annotations,
    },
    async (args) => toToolTextResult(await SHARED_KITCHEN_TOOLS.get_recipe.execute(args, ctx)),
  )

  server.registerTool(
    'check_allergens_and_swaps',
    {
      title: SHARED_KITCHEN_TOOLS.check_allergens_and_swaps.title,
      description: SHARED_KITCHEN_TOOLS.check_allergens_and_swaps.description,
      inputSchema: SHARED_KITCHEN_TOOLS.check_allergens_and_swaps.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.check_allergens_and_swaps.annotations,
    },
    async (args) =>
      toToolTextResult(await SHARED_KITCHEN_TOOLS.check_allergens_and_swaps.execute(args, ctx)),
  )

  server.registerTool(
    'convert_measurement',
    {
      title: SHARED_KITCHEN_TOOLS.convert_measurement.title,
      description: SHARED_KITCHEN_TOOLS.convert_measurement.description,
      inputSchema: SHARED_KITCHEN_TOOLS.convert_measurement.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.convert_measurement.annotations,
    },
    async (args) => toToolTextResult(await SHARED_KITCHEN_TOOLS.convert_measurement.execute(args)),
  )

  server.registerTool(
    'submit_feedback',
    {
      title: SHARED_KITCHEN_TOOLS.submit_feedback.title,
      description: SHARED_KITCHEN_TOOLS.submit_feedback.description,
      inputSchema: SHARED_KITCHEN_TOOLS.submit_feedback.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.submit_feedback.annotations,
    },
    async (args) => toToolTextResult(await SHARED_KITCHEN_TOOLS.submit_feedback.execute(args, ctx)),
  )

  server.registerTool(
    'create_recipe',
    {
      title: MCP_WRITE_TOOLS.create_recipe.title,
      description: MCP_WRITE_TOOLS.create_recipe.description,
      inputSchema: MCP_WRITE_TOOLS.create_recipe.inputSchema,
      annotations: MCP_WRITE_TOOLS.create_recipe.annotations,
    },
    async (args) => toToolTextResult(await MCP_WRITE_TOOLS.create_recipe.execute(args, ctx)),
  )

  server.registerTool(
    'create_remix',
    {
      title: MCP_WRITE_TOOLS.create_remix.title,
      description: MCP_WRITE_TOOLS.create_remix.description,
      inputSchema: MCP_WRITE_TOOLS.create_remix.inputSchema,
      annotations: MCP_WRITE_TOOLS.create_remix.annotations,
    },
    async (args) => toToolTextResult(await MCP_WRITE_TOOLS.create_remix.execute(args, ctx)),
  )

  server.registerTool(
    'update_recipe',
    {
      title: MCP_WRITE_TOOLS.update_recipe.title,
      description: MCP_WRITE_TOOLS.update_recipe.description,
      inputSchema: MCP_WRITE_TOOLS.update_recipe.inputSchema,
      annotations: MCP_WRITE_TOOLS.update_recipe.annotations,
    },
    async (args) => toToolTextResult(await MCP_WRITE_TOOLS.update_recipe.execute(args, ctx)),
  )

  server.registerTool(
    'add_comment',
    {
      title: MCP_WRITE_TOOLS.add_comment.title,
      description: MCP_WRITE_TOOLS.add_comment.description,
      inputSchema: MCP_WRITE_TOOLS.add_comment.inputSchema,
      annotations: MCP_WRITE_TOOLS.add_comment.annotations,
    },
    async (args) => toToolTextResult(await MCP_WRITE_TOOLS.add_comment.execute(args, ctx)),
  )

  return server
}

export async function handleMcpHttpRequest(request: Request): Promise<Response> {
  const auth = verifyMcpBearerToken(request.headers)
  if (!auth.ok) {
    return Response.json(
      { error: auth.error },
      {
        status: auth.status,
        headers:
          auth.status === 401
            ? { 'WWW-Authenticate': 'Bearer realm="recipes-mcp"' }
            : undefined,
      },
    )
  }

  if (request.method !== 'POST') {
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Method not allowed. This stateless MCP endpoint accepts POST requests only.',
        },
        id: null,
      },
      {
        status: 405,
        headers: { Allow: 'POST' },
      },
    )
  }

  const ctx = resolveMcpToolContext(request.headers)
  const server = createRecipesMcpServer(ctx)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })

  try {
    await server.connect(transport)
    return await transport.handleRequest(request)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal MCP server error'
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message,
        },
        id: null,
      },
      { status: 500 },
    )
  } finally {
    await transport.close().catch(() => {})
    await server.close().catch(() => {})
  }
}
