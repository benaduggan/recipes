import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDbForTests } from '@/server/db'
import { SAMPLE_RECIPES } from '@/server/db/seed'
import { handleMcpHttpRequest } from '@/server/mcp'
import {
  createRecipe,
  deleteFeedback,
  listFeedback,
  upsertUserProfile,
} from '@/server/recipes'

const TEST_MCP_KEY = 'test-secret-mcp-token-123'

function makeMcpRequest(
  body: unknown,
  options?: {
    method?: string
    token?: string | null
    headers?: Record<string, string>
  },
) {
  const headers = new Headers({
    Accept: 'application/json, text/event-stream',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.headers ?? {}),
  })

  if (options?.token !== null) {
    headers.set('Authorization', `Bearer ${options?.token ?? TEST_MCP_KEY}`)
  }

  return new Request('http://localhost:3000/api/mcp', {
    method: options?.method ?? 'POST',
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

async function callMcpTool(
  name: string,
  args: Record<string, unknown>,
  headers?: Record<string, string>,
) {
  const res = await handleMcpHttpRequest(
    makeMcpRequest(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name,
          arguments: args,
        },
      },
      { headers },
    ),
  )
  expect(res.status).toBe(200)
  const json = (await res.json()) as {
    result?: {
      isError?: boolean
      content: Array<{ type: string; text: string }>
    }
    error?: unknown
  }
  expect(json.error).toBeUndefined()
  expect(json.result?.isError).not.toBe(true)
  return JSON.parse(json.result!.content[0].text)
}

describe('Streamable HTTP MCP server (/api/mcp)', () => {
  let tmpDir: string
  let prevMcpKey: string | undefined

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-mcp-test-'))
    process.env.DATA_DIR = tmpDir
    prevMcpKey = process.env.MCP_API_KEY
    process.env.MCP_API_KEY = TEST_MCP_KEY
    closeDbForTests()
    for (const sample of SAMPLE_RECIPES) {
      createRecipe(sample)
    }
  })

  afterAll(() => {
    if (prevMcpKey === undefined) {
      delete process.env.MCP_API_KEY
    } else {
      process.env.MCP_API_KEY = prevMcpKey
    }
    closeDbForTests()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('enforces MCP_API_KEY configuration, Bearer auth, and POST-only stateless mode', async () => {
    // Missing MCP_API_KEY -> 503
    delete process.env.MCP_API_KEY
    const unconfigured = await handleMcpHttpRequest(
      makeMcpRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    )
    expect(unconfigured.status).toBe(503)

    // Restore key
    process.env.MCP_API_KEY = TEST_MCP_KEY

    // Missing Authorization header -> 401
    const missingAuth = await handleMcpHttpRequest(
      makeMcpRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { token: null }),
    )
    expect(missingAuth.status).toBe(401)
    expect(missingAuth.headers.get('www-authenticate')).toContain('Bearer')

    // Wrong token -> 401
    const wrongAuth = await handleMcpHttpRequest(
      makeMcpRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { token: 'wrong-key' }),
    )
    expect(wrongAuth.status).toBe(401)

    // GET on stateless endpoint -> 405
    const getRes = await handleMcpHttpRequest(makeMcpRequest(undefined, { method: 'GET' }))
    expect(getRes.status).toBe(405)
    expect(getRes.headers.get('allow')).toBe('POST')
  })

  it('handles initialize and lists all 5 shared kitchen tools', async () => {
    const initRes = await handleMcpHttpRequest(
      makeMcpRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest-client', version: '1.0.0' },
        },
      }),
    )
    expect(initRes.status).toBe(200)
    const initJson = (await initRes.json()) as {
      result?: { serverInfo?: { name: string } }
    }
    expect(initJson.result?.serverInfo?.name).toBe('friends-family-recipes')

    const listRes = await handleMcpHttpRequest(
      makeMcpRequest({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
      }),
    )
    expect(listRes.status).toBe(200)
    const listJson = (await listRes.json()) as {
      result?: { tools: Array<{ name: string }> }
    }
    const toolNames = listJson.result?.tools.map((t) => t.name).sort()
    expect(toolNames).toEqual([
      'check_allergens_and_swaps',
      'convert_measurement',
      'get_recipe',
      'search_recipes',
      'submit_feedback',
    ])
  })

  it('executes search_recipes, get_recipe, convert_measurement, check_allergens_and_swaps, and submit_feedback', async () => {
    // search_recipes
    const search = (await callMcpTool('search_recipes', {
      query: 'whiskey',
      recipeType: 'drink',
    })) as { totalMatches: number; recipes: Array<{ id: string; title: string }> }
    expect(search.totalMatches).toBe(1)
    expect(search.recipes[0].title).toBe('Pomegranate Whiskey Sour')

    // get_recipe
    const recipe = (await callMcpTool('get_recipe', {
      recipeId: search.recipes[0].id,
    })) as { found: boolean; title: string; ingredients: string[]; steps: string[] }
    expect(recipe.found).toBe(true)
    expect(recipe.title).toBe('Pomegranate Whiskey Sour')
    expect(recipe.ingredients.length).toBeGreaterThan(0)
    expect(recipe.steps.length).toBeGreaterThan(0)

    // convert_measurement
    const conv = (await callMcpTool('convert_measurement', {
      amount: 1.5,
      fromUnit: 'cup',
      ingredient: 'brown sugar',
    })) as { kind: string; densityUsed?: { gramsPerCup: number } }
    expect(conv.kind).toBe('volume')
    expect(conv.densityUsed?.gramsPerCup).toBe(213)

    // check_allergens_and_swaps using saved user dietary profile via X-MCP-User
    upsertUserProfile('local:alex', {
      avoidAllergens: ['dairy'],
      dietaryNotes: 'Lactose intolerant',
    })
    const swaps = (await callMcpTool(
      'check_allergens_and_swaps',
      { ingredients: ['butter', 'all-purpose flour'], context: 'baking' },
      { 'X-MCP-User': 'Alex' },
    )) as { guides: Array<{ allergen: string }> }
    expect(swaps.guides.map((g) => g.allergen)).toEqual(['dairy'])

    // submit_feedback respects X-MCP-User and tags MCP pageContext
    const fb = (await callMcpTool(
      'submit_feedback',
      {
        category: 'recipe-request',
        summary: 'Add sourdough focaccia recipe',
        details: 'Requested from MCP client.',
      },
      { 'X-MCP-User': 'Alex' },
    )) as { ok: boolean; id: string; submittedBy: string }
    expect(fb.ok).toBe(true)
    expect(fb.submittedBy).toBe('Alex')

    const saved = listFeedback().find((item) => item.id === fb.id)
    expect(saved?.pageContext).toBe('MCP (/api/mcp)')
    expect(saved?.submittedBy).toBe('Alex')

    deleteFeedback(fb.id)
  })
})
