import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDbForTests } from '@/server/db'
import { SAMPLE_RECIPES } from '@/server/db/seed'
import {
  createFeedback,
  createRecipe,
  deleteFeedback,
  getLibrarySnapshotForAi,
  listFeedback,
  updateFeedbackStatus,
} from '@/server/recipes'
import {
  buildKitchenAssistantSystemPrompt,
  createKitchenAssistantTools,
  type KitchenAssistantGlobalContext,
} from '@/server/ai'
import { convertKitchenMeasurement } from '@/lib/converter'

const EXEC_OPTS = { toolCallId: 'test-call-1', messages: [], context: {} }

describe('Sue assistant tools, global context, and app_feedback persistence', () => {
  let tmpDir: string

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-sue-test-'))
    process.env.DATA_DIR = tmpDir
    closeDbForTests()
    for (const sample of SAMPLE_RECIPES) {
      createRecipe(sample)
    }
  })

  afterAll(() => {
    closeDbForTests()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('builds global library snapshot and injects Sue global context into system prompt', () => {
    const library = getLibrarySnapshotForAi()
    expect(library.totalRecipes).toBe(5)
    expect(library.foodCount).toBe(4)
    expect(library.drinkCount).toBe(1)
    expect(library.tags).toContain('cocktail')

    const globalContext: KitchenAssistantGlobalContext = {
      authorName: 'Ben',
      currentDate: 'Saturday, November 28, 2026',
      defaultAltitudeFt: 5300,
      altitudeDefaultOn: false,
      library,
      currentPath: '/',
    }

    const prompt = buildKitchenAssistantSystemPrompt(null, globalContext)
    expect(prompt).toContain('You are "Sue"')
    expect(prompt).toContain('Talking to: Ben')
    expect(prompt).toContain('5,300 ft')
    expect(prompt).toContain('5 recipes (4 food, 1 drinks')
    expect(prompt).toContain('search_recipes')
    expect(prompt).toContain('submit_feedback')

    // Remix context clearly identifies the active remix and its instructions
    const remixPrompt = buildKitchenAssistantSystemPrompt(
      {
        kind: 'recipe',
        recipeId: 'corn-remix-1',
        rootRecipeId: 'corn-root',
        remixLabel: 'Brown Butter',
        remixNote: 'Brown the butter first for nutty depth.',
        recipeType: 'food',
        title: 'Sweet Corn Casserole',
        description: null,
        notes: null,
        tags: ['holiday'],
        remixes: [
          {
            id: 'corn-remix-1',
            remixLabel: 'Brown Butter',
            remixNote: 'Brown the butter first for nutty depth.',
          },
        ],
        baseServings: 8,
        servingsUnit: 'servings',
        multiplier: 1,
        measureMode: 'volume',
        highAltitude: false,
        altitudeEnabled: false,
        altitudeFt: 5300,
        ovenTempF: 350,
        altitudeTempF: null,
        prepTimeMin: 10,
        cookTimeMin: 45,
        panSize: '8x8 dish',
        scalingNotes: null,
        altitudeCookTimeNote: null,
        altitudeNotes: null,
        sourceUrl: null,
        ingredients: [
          {
            display: '1/2 cup butter',
            name: 'butter',
            note: 'browned',
            altitudeNote: null,
            sectionHeader: null,
          },
        ],
        steps: [{ number: 1, sectionHeader: null, body: 'Brown the butter in a saucepan.' }],
        recentComments: [],
      },
      globalContext,
    )
    expect(remixPrompt).toContain('VIEWING REMIX "Brown Butter" OF "Sweet Corn Casserole"')
    expect(remixPrompt).toContain('Remix: Brown Butter (id: corn-remix-1) [currently viewing]')
    expect(remixPrompt).toContain('INSTRUCTIONS (Brown Butter remix):')
    expect(remixPrompt).toContain('Brown the butter in a saucepan.')
  })

  it('executes search_recipes, get_recipe, convert_measurement, and submit_feedback tools', async () => {
    const library = getLibrarySnapshotForAi()
    const globalContext: KitchenAssistantGlobalContext = {
      authorName: 'Alex',
      currentDate: 'Saturday, November 28, 2026',
      defaultAltitudeFt: 5300,
      altitudeDefaultOn: false,
      library,
      currentPath: '/',
    }

    const tools = createKitchenAssistantTools({ pageContext: null, globalContext })
    expect('propose_remix' in tools).toBe(false)

    // search_recipes
    const searchRes = (await tools.search_recipes.execute!(
      { query: 'whiskey', recipeType: 'drink', limit: 5 },
      EXEC_OPTS,
    )) as { totalMatches: number; recipes: Array<{ id: string; title: string; url: string }> }
    expect(searchRes.totalMatches).toBe(1)
    expect(searchRes.recipes[0].title).toBe('Pomegranate Whiskey Sour')
    expect(searchRes.recipes[0].url).toBe(`/recipes/${searchRes.recipes[0].id}`)

    // get_recipe
    const getRes = (await tools.get_recipe.execute!(
      { recipeId: searchRes.recipes[0].id },
      EXEC_OPTS,
    )) as { found: boolean; title?: string; ingredients?: string[]; steps?: string[] }
    expect(getRes.found).toBe(true)
    expect(getRes.title).toBe('Pomegranate Whiskey Sour')
    expect(getRes.ingredients!.length).toBeGreaterThan(0)
    expect(getRes.steps!.length).toBeGreaterThan(0)

    // convert_measurement (volume -> weight using pantry density)
    const convRes = (await tools.convert_measurement.execute!(
      { amount: 1.5, fromUnit: 'cup', ingredient: 'brown sugar' },
      EXEC_OPTS,
    )) as {
      kind: string
      densityUsed?: { gramsPerCup: number } | null
      crossUnitEquivalents?: Array<{ label: string; formatted: string }>
    }
    expect(convRes.kind).toBe('volume')
    expect(convRes.densityUsed?.gramsPerCup).toBe(213)
    expect(convRes.crossUnitEquivalents?.some((r) => r.formatted.includes('320 g'))).toBe(true)

    // convert_measurement (temperature)
    const tempRes = convertKitchenMeasurement({ amount: 375, fromUnit: 'F' })
    expect(tempRes.temperature).toEqual({
      fahrenheit: 375,
      celsius: 191,
      convectionF: 350,
      convectionC: 176,
    })

    // submit_feedback persists to SQLite and is visible via listFeedback
    const fbRes = (await tools.submit_feedback.execute!(
      {
        category: 'recipe-request',
        summary: 'Add Grandma’s apple pie recipe',
        details: 'Alex requested adding Grandma’s Thanksgiving apple pie to the family book.',
      },
      EXEC_OPTS,
    )) as { ok: boolean; id: string; category: string; submittedBy: string }
    expect(fbRes.ok).toBe(true)
    expect(fbRes.category).toBe('recipe-request')
    expect(fbRes.submittedBy).toBe('Alex')

    const allFb = listFeedback()
    expect(allFb).toHaveLength(1)
    expect(allFb[0].id).toBe(fbRes.id)
    expect(allFb[0].status).toBe('open')
    expect(allFb[0].submittedBy).toBe('Alex')

    // Feedback status toggle and ordering (open first)
    const fb2 = createFeedback({
      category: 'feature',
      summary: 'Add shopping list export',
      details: 'Export ingredients to a checklist.',
      submittedBy: 'Ben',
    })
    updateFeedbackStatus(fbRes.id, 'resolved')
    const ordered = listFeedback()
    expect(ordered[0].id).toBe(fb2.id)
    expect(ordered[1].id).toBe(fbRes.id)
    expect(ordered[1].status).toBe('resolved')

    deleteFeedback(fbRes.id)
    deleteFeedback(fb2.id)
    expect(listFeedback()).toHaveLength(0)
  })
})
