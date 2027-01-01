import crypto from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { getMcpApiKey } from './env'
import { resolveAuthorName, resolveUserKey } from './identity'
import { getUserProfile } from './recipes'
import { MCP_WRITE_TOOLS, SHARED_KITCHEN_TOOLS, type SharedToolContext } from './tools'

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
    dietaryRestrictions:
      serverProfile.updatedAt !== null
        ? {
            avoidAllergens: serverProfile.avoidAllergens,
            dietaryNotes: serverProfile.dietaryNotes,
          }
        : undefined,
  }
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
  const server = new McpServer({
    name: 'friends-family-recipes',
    version: '1.0.0',
  })

  server.registerTool(
    'search_recipes',
    {
      title: SHARED_KITCHEN_TOOLS.search_recipes.title,
      description: SHARED_KITCHEN_TOOLS.search_recipes.description,
      inputSchema: SHARED_KITCHEN_TOOLS.search_recipes.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.search_recipes.annotations,
    },
    async (args) => toToolTextResult(await SHARED_KITCHEN_TOOLS.search_recipes.execute(args)),
  )

  server.registerTool(
    'get_recipe',
    {
      title: SHARED_KITCHEN_TOOLS.get_recipe.title,
      description: SHARED_KITCHEN_TOOLS.get_recipe.description,
      inputSchema: SHARED_KITCHEN_TOOLS.get_recipe.inputSchema,
      annotations: SHARED_KITCHEN_TOOLS.get_recipe.annotations,
    },
    async (args) => toToolTextResult(await SHARED_KITCHEN_TOOLS.get_recipe.execute(args)),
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
