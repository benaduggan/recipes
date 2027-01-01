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
  getRecipeById,
  listFeedback,
  listRecipeRevisions,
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
  let prevPublicBaseUrl: string | undefined

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-mcp-test-'))
    process.env.DATA_DIR = tmpDir
    prevMcpKey = process.env.MCP_API_KEY
    prevPublicBaseUrl = process.env.PUBLIC_BASE_URL
    process.env.MCP_API_KEY = TEST_MCP_KEY
    delete process.env.PUBLIC_BASE_URL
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
    if (prevPublicBaseUrl === undefined) {
      delete process.env.PUBLIC_BASE_URL
    } else {
      process.env.PUBLIC_BASE_URL = prevPublicBaseUrl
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

  it('handles initialize with kitchen instructions and lists all 10 MCP tools with annotations', async () => {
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
      result?: { serverInfo?: { name: string }; instructions?: string }
    }
    expect(initJson.result?.serverInfo?.name).toBe('friends-family-recipes')
    expect(initJson.result?.instructions).toContain('Friends & Family Recipe Book')
    expect(initJson.result?.instructions).toContain('fl oz')
    expect(initJson.result?.instructions).toContain('create_remix')
    expect(initJson.result?.instructions).toContain('cocktail')

    const listRes = await handleMcpHttpRequest(
      makeMcpRequest({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
      }),
    )
    expect(listRes.status).toBe(200)
    const listJson = (await listRes.json()) as {
      result?: {
        tools: Array<{
          name: string
          annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }
        }>
      }
    }
    const tools = listJson.result?.tools ?? []
    const toolNames = tools.map((t) => t.name).sort()
    expect(toolNames).toEqual([
      'add_comment',
      'check_allergens_and_swaps',
      'convert_measurement',
      'create_recipe',
      'create_remix',
      'get_kitchen_context',
      'get_recipe',
      'search_recipes',
      'submit_feedback',
      'update_recipe',
    ])

    const byName = Object.fromEntries(tools.map((t) => [t.name, t]))
    expect(byName.get_kitchen_context.annotations?.readOnlyHint).toBe(true)
    expect(byName.search_recipes.annotations?.readOnlyHint).toBe(true)
    expect(byName.create_recipe.annotations?.readOnlyHint).toBe(false)
    expect(byName.create_recipe.annotations?.destructiveHint).toBe(false)
    expect(byName.create_remix.annotations?.readOnlyHint).toBe(false)
    expect(byName.update_recipe.annotations?.readOnlyHint).toBe(false)
    expect(byName.update_recipe.annotations?.destructiveHint).toBe(true)
    expect(byName.add_comment.annotations?.readOnlyHint).toBe(false)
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

  it('executes create_recipe, create_remix, update_recipe (with revision snapshot), and add_comment', async () => {
    // create_recipe
    const created = (await callMcpTool(
      'create_recipe',
      {
        title: 'Quick Garlic Butter Pasta',
        recipeType: 'food',
        description: 'Fast weeknight pasta with browned garlic butter.',
        servings: 4,
        servingsUnit: 'servings',
        prepTimeMin: 5,
        cookTimeMin: 15,
        ingredients: [
          { quantity: 1, unit: 'lb', name: 'spaghetti' },
          { quantity: 4, unit: 'tbsp', name: 'butter', note: 'unsalted' },
          { quantity: 4, name: 'garlic cloves', note: 'thinly sliced' },
        ],
        steps: [
          { body: 'Boil spaghetti in salted water until al dente.' },
          { body: 'Sauté garlic in butter until fragrant, then toss with pasta.' },
        ],
        tags: ['weeknight', 'pasta'],
        allergens: ['wheat', 'gluten', 'dairy'],
      },
      { 'X-MCP-User': 'Ben' },
    )) as {
      ok: boolean
      id: string
      url: string
      createdBy: string
      ingredientCount: number
      stepCount: number
    }
    expect(created.ok).toBe(true)
    expect(created.url).toBe(`/recipes/${created.id}`)
    expect(created.createdBy).toBe('Ben')
    expect(created.ingredientCount).toBe(3)
    expect(created.stepCount).toBe(2)

    // update_recipe preserves untouched fields and records a revision snapshot
    const updated = (await callMcpTool(
      'update_recipe',
      {
        recipeId: created.id,
        changeSummary: 'Add lemon zest note and bump cook time',
        cookTimeMin: 18,
        notes: 'Finish with fresh lemon zest and cracked black pepper.',
      },
      { 'X-MCP-User': 'Ben' },
    )) as {
      ok: boolean
      id: string
      historyUrl: string
      changedFields: string[]
      changeSummary: string
    }
    expect(updated.ok).toBe(true)
    expect(updated.historyUrl).toBe(`/recipes/${created.id}/history`)
    expect(updated.changedFields).toEqual(['notes', 'cookTimeMin'])
    expect(updated.changeSummary).toBe('Add lemon zest note and bump cook time')

    const reloaded = getRecipeById(created.id)
    expect(reloaded?.cookTimeMin).toBe(18)
    expect(reloaded?.notes).toContain('lemon zest')
    expect(reloaded?.ingredients).toHaveLength(3)
    expect(listRecipeRevisions(created.id).length).toBeGreaterThanOrEqual(1)

    // create_remix attaches to root recipe and inherits omitted fields
    const remix = (await callMcpTool(
      'create_remix',
      {
        parentRecipeId: created.id,
        remixLabel: 'Spicy Chili Crisp',
        remixNote: 'Swirls in chili crisp at the end for heat and crunch.',
        notes: 'Top with 2 tbsp chili crisp right before serving.',
      },
      { 'X-MCP-User': 'Alex' },
    )) as {
      ok: boolean
      id: string
      rootRecipeId: string
      url: string
      remixLabel: string
      createdBy: string
      ingredientCount: number
    }
    expect(remix.ok).toBe(true)
    expect(remix.rootRecipeId).toBe(created.id)
    expect(remix.url).toBe(`/recipes/${created.id}?remix=${remix.id}`)
    expect(remix.remixLabel).toBe('Spicy Chili Crisp')
    expect(remix.createdBy).toBe('Alex')
    expect(remix.ingredientCount).toBe(3)

    // add_comment on the remix
    const comment = (await callMcpTool(
      'add_comment',
      {
        recipeId: remix.id,
        body: 'Made this tonight — extra garlic was a huge hit!',
      },
      { 'X-MCP-User': 'Alex' },
    )) as {
      ok: boolean
      id: string
      recipeId: string
      authorName: string
      url: string
    }
    expect(comment.ok).toBe(true)
    expect(comment.recipeId).toBe(remix.id)
    expect(comment.authorName).toBe('Alex')
    expect(comment.url).toBe(`/recipes/${created.id}?remix=${remix.id}`)

    // Non-existent recipe returns ok: false cleanly
    const missing = (await callMcpTool('update_recipe', {
      recipeId: 'does-not-exist',
      title: 'Nope',
    })) as { ok: boolean; error: string }
    expect(missing.ok).toBe(false)
    expect(missing.error).toContain('was not found')
  })

  it('returns kitchen context and formats absolute URLs when PUBLIC_BASE_URL is configured', async () => {
    process.env.PUBLIC_BASE_URL = 'https://recipes.example.com/'
    try {
      const ctx = (await callMcpTool('get_kitchen_context', {}, { 'X-MCP-User': 'Alex' })) as {
        authorName: string
        publicBaseUrl: string | null
        defaultAltitudeFt: number
        dietaryRestrictions: { avoidAllergens: string[]; dietaryNotes: string | null }
        library: { totalRecipes: number; tags: string[] }
      }
      expect(ctx.authorName).toBe('Alex')
      expect(ctx.publicBaseUrl).toBe('https://recipes.example.com')
      expect(ctx.defaultAltitudeFt).toBeGreaterThan(0)
      expect(ctx.dietaryRestrictions.avoidAllergens).toEqual(['dairy'])
      expect(ctx.library.tags).toContain('cocktail')

      const search = (await callMcpTool('search_recipes', {
        query: 'whiskey',
        recipeType: 'drink',
      })) as { recipes: Array<{ id: string; url: string }> }
      expect(search.recipes[0].url).toBe(
        `https://recipes.example.com/recipes/${search.recipes[0].id}`,
      )
    } finally {
      delete process.env.PUBLIC_BASE_URL
    }
  })
})
