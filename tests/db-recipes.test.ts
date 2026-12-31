import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDbForTests, getSqlite } from '@/server/db'
import { SAMPLE_CORN_CASSEROLE, SAMPLE_RECIPES } from '@/server/db/seed'
import { RecipeInputSchema } from '@/lib/types'
import {
  extractHeaderIdentity,
  resolveAuthorName,
  resolveUserKey,
} from '@/server/identity'
import {
  addPhotoRecord,
  createComment,
  createRecipe,
  deleteComment,
  generateShareToken,
  getAppSettings,
  getHomeContextForAi,
  getRecipeById,
  getRecipeByShareToken,
  getRecipeFamilyBundle,
  getScopedSharePhoto,
  getUserProfile,
  listAllTags,
  listDeletedRecipes,
  listRecipeRevisions,
  listRecipes,
  permanentlyDeleteRecipe,
  promotePhotoToHero,
  restoreDeletedRecipe,
  restoreRecipeRevision,
  revokeShareToken,
  softDeleteRecipe,
  setRecipeFavorite,
  updateAppSettings,
  updateRecipe,
  upsertUserProfile,
} from '@/server/recipes'
import {
  listBackups,
  msUntilNextWeeklyBackup,
  pruneOldBackups,
  runSqliteBackup,
} from '@/server/backup'

describe('SQLite + Drizzle + FTS5 + Revisions + Share + Backup integration', () => {
  let tmpDir: string

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-test-'))
    process.env.DATA_DIR = tmpDir
    closeDbForTests()
  })

  afterAll(() => {
    closeDbForTests()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('runs SQLite in WAL mode', () => {
    const sqlite = getSqlite()
    const mode = sqlite.pragma('journal_mode', { simple: true })
    expect(String(mode).toLowerCase()).toBe('wal')
  })

  it('creates, searches via FTS5, filters by multiple tags, updates with revision snapshots, and restores', () => {
    const created = createRecipe(SAMPLE_CORN_CASSEROLE)
    expect(created.id).toContain('corn-casserole')
    expect(created.ingredients).toHaveLength(SAMPLE_CORN_CASSEROLE.ingredients.length)
    expect(created.tags.map((t) => t.name)).toContain('holiday')

    // FTS5 ingredient search & summary ingredients payload
    const jiffyMatches = listRecipes({ q: 'jiffy' })
    expect(jiffyMatches.map((r) => r.id)).toContain(created.id)
    const createdSummary = jiffyMatches.find((r) => r.id === created.id)!
    expect(createdSummary.ingredients).toHaveLength(SAMPLE_CORN_CASSEROLE.ingredients.length)
    expect(createdSummary.ingredients.map((i) => i.name)).toEqual(
      SAMPLE_CORN_CASSEROLE.ingredients.map((i) => i.name),
    )

    const sourCreamMatches = listRecipes({ q: 'sour cream' })
    expect(sourCreamMatches.map((r) => r.id)).toContain(created.id)

    // Multi-tag AND filter
    expect(listRecipes({ tags: ['holiday', 'baking'] }).map((r) => r.id)).toContain(
      created.id,
    )
    expect(listRecipes({ tags: ['holiday', 'nonexistent'] })).toHaveLength(0)

    // No-op update (even with tags reordered) should NOT create a revision or bump updatedAt
    const noopResult = updateRecipe(created.id, {
      ...SAMPLE_CORN_CASSEROLE,
      tags: [...SAMPLE_CORN_CASSEROLE.tags].reverse(),
      authorName: 'Alex',
    })
    expect(noopResult.updatedAt).toBe(created.updatedAt)
    expect(listRecipeRevisions(created.id)).toHaveLength(0)

    // Update recipe -> snapshot saved before edit
    const updated = updateRecipe(created.id, {
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Grandma Sweet Corn Pudding',
      servings: 10,
      authorName: 'Alex',
    })
    expect(updated.title).toBe('Grandma Sweet Corn Pudding')
    expect(updated.servings).toBe(10)

    const revisions = listRecipeRevisions(created.id)
    expect(revisions).toHaveLength(1)
    expect(revisions[0].editedBy).toBe('Alex')

    // Restore original version -> creates a 2nd snapshot so nothing is lost
    const restored = restoreRecipeRevision(created.id, revisions[0].id, 'Ben')
    expect(restored.title).toBe(SAMPLE_CORN_CASSEROLE.title)
    expect(restored.servings).toBe(8)
    expect(listRecipeRevisions(created.id)).toHaveLength(2)
  })

  it('enforces strict share-link isolation and scoped media checks', async () => {
    const r1 = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Shared Recipe One',
      authorName: 'Ellie',
    })
    const r2 = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Private Recipe Two',
      authorName: 'Ellie',
    })

    const galleryPhoto = addPhotoRecord({
      recipeId: r1.id,
      filePath: '2026-11/g1.webp',
      thumbPath: '2026-11/g1-thumb.webp',
      uploadedBy: 'Ellie',
      setAsHero: true,
    })

    const otherPhoto = addPhotoRecord({
      recipeId: r2.id,
      filePath: '2026-11/g2.webp',
      thumbPath: '2026-11/g2-thumb.webp',
      uploadedBy: 'Ellie',
    })

    const comment = createComment({
      recipeId: r1.id,
      authorName: 'Sam',
      body: 'Turned out delicious!',
    })
    const commentPhoto = addPhotoRecord({
      recipeId: r1.id,
      commentId: comment.id,
      filePath: '2026-11/c1.webp',
      thumbPath: '2026-11/c1-thumb.webp',
      uploadedBy: 'Sam',
    })

    // Ready-to-go share token is automatically provisioned on recipe creation
    expect(r1.shareToken).toBeTruthy()
    expect(r1.shareToken!.length).toBeGreaterThanOrEqual(20)
    expect(r2.shareToken).toBeTruthy()
    expect(r2.shareToken).not.toBe(r1.shareToken)

    // Backfill guarantees legacy recipes without a share_token receive one on DB init
    const sqlite = getSqlite()
    sqlite.prepare('UPDATE recipes SET share_token = NULL WHERE id = ?').run(r2.id)
    expect(getRecipeById(r2.id)?.shareToken).toBeNull()
    closeDbForTests()
    expect(getRecipeById(r2.id)?.shareToken).toBeTruthy()

    const initialToken = r1.shareToken!
    const shared = getRecipeByShareToken(initialToken)
    expect(shared).not.toBeNull()
    expect(shared!.id).toBe(r1.id)
    expect(shared!.comments).toHaveLength(0)

    // Regenerating rotates the link and invalidates the previous token
    const token = generateShareToken(r1.id)
    expect(token.length).toBeGreaterThanOrEqual(20)
    expect(token).not.toBe(initialToken)
    expect(getRecipeByShareToken(initialToken)).toBeNull()
    expect(getRecipeByShareToken(token)?.id).toBe(r1.id)

    // Scoped media checks
    expect(getScopedSharePhoto(token, galleryPhoto.id)?.id).toBe(galleryPhoto.id)
    expect(getScopedSharePhoto(token, commentPhoto.id)).toBeNull()
    expect(getScopedSharePhoto(token, otherPhoto.id)).toBeNull()
    expect(getScopedSharePhoto('invalid-token-123456', galleryPhoto.id)).toBeNull()

    // Promoting comment photo to hero preserves it even if comment is deleted
    promotePhotoToHero(r1.id, commentPhoto.id)
    await deleteComment(comment.id)
    expect(getRecipeById(r1.id)?.heroPhotoId).toBe(commentPhoto.id)

    // Revoking token immediately blocks access
    revokeShareToken(r1.id)
    expect(getRecipeByShareToken(token)).toBeNull()
    expect(getScopedSharePhoto(token, galleryPhoto.id)).toBeNull()
  })

  it('supports soft delete, Trash restore, permanent delete, settings, AI home index, and VACUUM INTO backups', async () => {
    const rec = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Trashable Soup',
      authorName: 'Ben',
    })

    softDeleteRecipe(rec.id, 'Ben')
    expect(getRecipeById(rec.id)).toBeNull()
    expect(listRecipes({ q: 'Trashable' })).toHaveLength(0)
    expect(listDeletedRecipes().map((r) => r.id)).toContain(rec.id)

    restoreDeletedRecipe(rec.id)
    expect(getRecipeById(rec.id)?.title).toBe('Trashable Soup')
    expect(listRecipes({ q: 'Trashable' }).map((r) => r.id)).toContain(rec.id)

    // Home AI context (lightweight count — Sue uses search_recipes/get_recipe tools)
    const homeCtx = getHomeContextForAi()
    expect(homeCtx.kind).toBe('home')
    expect(homeCtx.totalRecipes).toBeGreaterThan(0)

    // Settings persistence (high-altitude mode defaults OFF)
    expect(getAppSettings().altitudeDefaultOn).toBe(false)
    updateAppSettings({ defaultAltitudeFt: 5280, altitudeDefaultOn: true })
    expect(getAppSettings().defaultAltitudeFt).toBe(5280)
    expect(getAppSettings().altitudeDefaultOn).toBe(true)

    // Online SQLite backup via VACUUM INTO + weekly schedule + retention pruning
    const b1 = runSqliteBackup({ manual: true })
    expect(b1.sizeBytes).toBeGreaterThan(0)
    expect(listBackups().some((b) => b.filename === b1.filename)).toBe(true)
    expect(pruneOldBackups(12)).toBe(0)
    const nextWeekly = msUntilNextWeeklyBackup(new Date('2026-11-28T12:00:00'))
    expect(nextWeekly).toBeGreaterThan(0)
    expect(nextWeekly).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000)

    // Caddy auth header identity takes precedence over client fallback
    const headers = new Headers({
      'x-token-user-name': 'Ben Duggan',
      'x-token-user-email': 'benaduggan@gmail.com',
    })
    expect(extractHeaderIdentity(headers)).toEqual({
      name: 'Ben Duggan',
      email: 'benaduggan@gmail.com',
    })
    expect(resolveAuthorName(headers, 'Spoofed')).toBe('Ben Duggan')
    expect(resolveAuthorName(new Headers(), 'Local Dev')).toBe('Local Dev')

    // All built-in sample family recipes can be seeded cleanly
    expect(SAMPLE_RECIPES).toHaveLength(5)
    for (const sample of SAMPLE_RECIPES) {
      const inserted = createRecipe(sample)
      expect(inserted.ingredients.length).toBeGreaterThan(0)
      expect(inserted.steps.length).toBeGreaterThan(0)
    }

    // Food vs Drink filtering, type-scoped tags, and notes FTS5 search
    const drinksOnly = listRecipes({ recipeType: 'drink' })
    expect(drinksOnly.length).toBe(1)
    expect(drinksOnly[0].title).toBe('Pomegranate Whiskey Sour')
    expect(drinksOnly[0].recipeType).toBe('drink')

    const foodsOnly = listRecipes({ recipeType: 'food' })
    expect(foodsOnly.every((r) => r.recipeType === 'food')).toBe(true)
    expect(foodsOnly.some((r) => r.title === 'Pomegranate Whiskey Sour')).toBe(false)

    const drinkTags = listAllTags('drink').map((t) => t.name)
    expect(drinkTags).toContain('cocktail')
    expect(drinkTags).not.toContain('baking')

    const foodTags = listAllTags('food').map((t) => t.name)
    expect(foodTags).toContain('baking')
    expect(foodTags).not.toContain('cocktail')

    // Notes field is indexed in FTS5
    const notesMatch = listRecipes({ q: 'Muddled Smash', recipeType: 'drink' })
    expect(notesMatch.map((r) => r.title)).toContain('Pomegranate Whiskey Sour')

    // Permanent delete
    await permanentlyDeleteRecipe(rec.id)
    expect(getRecipeById(rec.id, { includeDeleted: true })).toBeNull()
  })

  it('supports 1-level remixes hidden from main list, FTS rollup, shared comments, and hero fallback', () => {
    // Validation requires remixLabel + remixNote when parentRecipeId is provided
    const invalidRemix = RecipeInputSchema.safeParse({
      ...SAMPLE_CORN_CASSEROLE,
      parentRecipeId: 'some-parent',
      remixLabel: 'Brown Butter',
      remixNote: '',
    })
    expect(invalidRemix.success).toBe(false)

    const root = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Remixable Corn Casserole',
      authorName: 'Mom',
    })
    const rootHero = addPhotoRecord({
      recipeId: root.id,
      filePath: '2026-11/root-hero.webp',
      thumbPath: '2026-11/root-hero-thumb.webp',
      uploadedBy: 'Mom',
      setAsHero: true,
    })

    const remix1 = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      parentRecipeId: root.id,
      remixLabel: "Ben's Brown Butter",
      remixNote: 'Browning the butter and adding caramelized onions adds rich nutty depth.',
      title: 'Remixable Corn Casserole',
      authorName: 'Ben',
      ingredients: [
        ...SAMPLE_CORN_CASSEROLE.ingredients,
        {
          sortOrder: 6,
          sectionHeader: null,
          quantity: 1,
          quantityMax: null,
          unit: 'cup',
          weightGrams: null,
          weightIsEstimated: false,
          name: 'caramelized shallots',
          note: 'folded in',
          badge: null,
          altitudeNote: null,
        },
      ],
    })
    expect(remix1.parentRecipeId).toBe(root.id)

    // Remixing a remix enforces 1-level hierarchy off root original
    const remix2 = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      parentRecipeId: remix1.id,
      remixLabel: 'Spicy Jalapeño',
      remixNote: 'Adds diced pickled jalapeños for heat.',
      title: 'Remixable Corn Casserole',
      authorName: 'Sam',
    })
    expect(remix2.parentRecipeId).toBe(root.id)

    // Remixes are hidden from main list, while root card displays remixCount = 2
    const mainList = listRecipes({})
    expect(mainList.some((r) => r.id === remix1.id)).toBe(false)
    expect(mainList.some((r) => r.id === remix2.id)).toBe(false)
    const rootCard = mainList.find((r) => r.id === root.id)
    expect(rootCard?.remixCount).toBe(2)

    // Searching a remix-only ingredient rolls up to the root card with matchedRemix
    const searchHits = listRecipes({ q: 'caramelized shallots' })
    const rolledUp = searchHits.find((r) => r.id === root.id)
    expect(rolledUp).toBeDefined()
    expect(rolledUp?.matchedRemix).toEqual({
      id: remix1.id,
      remixLabel: "Ben's Brown Butter",
    })

    // Tag-only filter matching BOTH root and remix should NOT mark root as matchedRemix
    const tagMatches = listRecipes({ tags: ['holiday'] })
    const rootTagCard = tagMatches.find((r) => r.id === root.id)
    expect(rootTagCard).toBeDefined()
    expect(rootTagCard?.matchedRemix).toBeNull()

    // Shared family comments include both Original and Remix comments tagged with remixLabel
    createComment({ recipeId: root.id, authorName: 'Mom', body: 'Classic holiday favorite!' })
    createComment({ recipeId: remix1.id, authorName: 'Ben', body: 'Shallots were amazing.' })

    const bundle = getRecipeFamilyBundle(root.id, remix1.id)
    expect(bundle).not.toBeNull()
    expect(bundle!.rootRecipe.id).toBe(root.id)
    expect(bundle!.activeRecipe.id).toBe(remix1.id)
    expect(bundle!.remixes).toHaveLength(2)
    expect(bundle!.fallbackHeroPhoto?.id).toBe(rootHero.id)
    expect(bundle!.sharedComments).toHaveLength(2)
    const momComment = bundle!.sharedComments.find((c) => c.authorName === 'Mom')
    const benComment = bundle!.sharedComments.find((c) => c.authorName === 'Ben')
    expect(momComment?.recipeLabel).toBeNull()
    expect(benComment?.recipeLabel).toBe("Ben's Brown Butter")

    // Soft-deleting the root promotes oldest active remix so remixes aren't orphaned
    softDeleteRecipe(root.id, 'Mom')
    const promoted = getRecipeById(remix1.id)
    const sibling = getRecipeById(remix2.id)
    expect(promoted?.parentRecipeId).toBeNull()
    expect(sibling?.parentRecipeId).toBe(remix1.id)
  })

  it('ranks FTS5 title matches above description matches, scopes comment photos, and promotes orphaned restored remixes', () => {
    const descMatch = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Savory Skillet Bake',
      description: 'Tastes amazing with cardamombuzz spice and cardamombuzz glaze.',
      authorName: 'Ben',
    })
    const titleMatch = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Cardamombuzz Sweet Rolls',
      description: 'Soft breakfast rolls.',
      authorName: 'Ben',
    })
    const ftsRanked = listRecipes({ q: 'cardamombuzz' })
    expect(ftsRanked[0]?.id).toBe(titleMatch.id)
    expect(ftsRanked[1]?.id).toBe(descMatch.id)
    for (const sort of ['recent', 'alpha', 'cooked'] as const) {
      expect(listRecipes({ q: 'cardamombuzz', sort }).map((r) => r.id))
        .toEqual(ftsRanked.map((r) => r.id))
    }
    const exactMatch = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Cardamombuzz',
      authorName: 'Ben',
    })
    expect(listRecipes({ q: 'CARDAMOMBUZZ!', sort: 'alpha' })[0]?.id).toBe(exactMatch.id)
    expect(listRecipes({ q: 'cardamombuzz sweet ro' })[0]?.id).toBe(titleMatch.id)

    // createComment ignores photoIds belonging to another recipe
    const foreignPhoto = addPhotoRecord({
      recipeId: titleMatch.id,
      filePath: '2026-11/foreign.webp',
      thumbPath: '2026-11/foreign-thumb.webp',
      uploadedBy: 'Ben',
      setAsHero: true,
    })
    const c = createComment({
      recipeId: descMatch.id,
      authorName: 'Alex',
      body: 'Attempting cross-recipe photo attach',
      photoIds: [foreignPhoto.id],
    })
    expect(c.photos).toHaveLength(0)

    // Shared remix can serve parent's promoted-comment hero photo
    const parentComment = createComment({
      recipeId: titleMatch.id,
      authorName: 'Ben',
      body: 'Fresh from the oven',
    })
    const parentCommentPhoto = addPhotoRecord({
      recipeId: titleMatch.id,
      commentId: parentComment.id,
      filePath: '2026-11/promoted-hero.webp',
      thumbPath: '2026-11/promoted-hero-thumb.webp',
      uploadedBy: 'Ben',
    })
    promotePhotoToHero(titleMatch.id, parentCommentPhoto.id)

    const childRemix = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      parentRecipeId: titleMatch.id,
      remixLabel: 'Orange Glaze',
      remixNote: 'Adds orange zest to the icing.',
      title: 'Cardamombuzz Sweet Rolls',
      authorName: 'Alex',
    })
    const remixToken = generateShareToken(childRemix.id)
    expect(getScopedSharePhoto(remixToken, parentCommentPhoto.id)?.id).toBe(parentCommentPhoto.id)

    // Soft-delete remix, then soft-delete parent, then restore remix -> promotes to visible root
    softDeleteRecipe(childRemix.id, 'Alex')
    softDeleteRecipe(titleMatch.id, 'Ben')
    const restoredOrphan = restoreDeletedRecipe(childRemix.id)
    expect(restoredOrphan.parentRecipeId).toBeNull()
    expect(listRecipes({}).some((r) => r.id === childRemix.id)).toBe(true)
  })

  it('persists recipe allergens, tracks revisions, filters with excludeAllergens (including safe remix rollup), and saves user dietary profiles', () => {
    const dairyRoot = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Allergen Filterable Tart',
      authorName: 'Ben',
      allergens: ['dairy', 'eggs', 'wheat', 'gluten'],
      allergensReviewed: true,
    })
    expect(dairyRoot.allergens).toEqual(['dairy', 'eggs', 'wheat', 'gluten'])
    expect(dairyRoot.allergensReviewed).toBe(true)

    // Updating allergens creates a revision snapshot and restores cleanly
    const updated = updateRecipe(dairyRoot.id, {
      ...SAMPLE_CORN_CASSEROLE,
      title: 'Allergen Filterable Tart',
      authorName: 'Ellie',
      allergens: ['dairy', 'eggs', 'wheat', 'gluten', 'tree-nuts'],
      allergensReviewed: true,
    })
    expect(updated.allergens).toContain('tree-nuts')
    const revisions = listRecipeRevisions(dairyRoot.id)
    expect(revisions.length).toBeGreaterThanOrEqual(1)
    const restored = restoreRecipeRevision(dairyRoot.id, revisions[0].id, 'Ben')
    expect(restored.allergens).toEqual(['dairy', 'eggs', 'wheat', 'gluten'])

    // Excluding dairy hides dairyRoot initially
    expect(listRecipes({ excludeAllergens: ['dairy'] }).some((r) => r.id === dairyRoot.id)).toBe(
      false,
    )

    // Adding a dairy-free remix rolls up the safe remix onto the card when dairy is excluded
    const dairyFreeRemix = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      parentRecipeId: dairyRoot.id,
      remixLabel: 'Dairy-Free',
      remixNote: 'Uses plant butter and oat milk.',
      title: 'Allergen Filterable Tart',
      authorName: 'Ellie',
      allergens: ['eggs', 'wheat', 'gluten'],
      allergensReviewed: true,
    })
    const safeResults = listRecipes({ excludeAllergens: ['dairy'] })
    const rolledUpSafe = safeResults.find((r) => r.id === dairyRoot.id)
    expect(rolledUpSafe).toBeDefined()
    expect(rolledUpSafe?.matchedRemix).toEqual({
      id: dairyFreeRemix.id,
      remixLabel: 'Dairy-Free',
    })

    // User dietary profile persistence & key resolution
    const caddyHeaders = new Headers({
      'x-token-user-name': 'Ben Duggan',
      'x-token-user-email': 'BenADuggan@gmail.com',
    })
    const userKey = resolveUserKey(caddyHeaders)
    expect(userKey).toBe('email:benaduggan@gmail.com')
    expect(resolveUserKey(new Headers(), 'Ellie')).toBe('local:ellie')

    expect(getUserProfile(userKey).updatedAt).toBeNull()
    const savedProfile = upsertUserProfile(userKey, {
      displayName: 'Ben Duggan',
      avoidAllergens: ['peanuts', 'dairy', 'chicken'],
      dietaryNotes: 'No cilantro',
    })
    expect(savedProfile.avoidAllergens).toEqual(['peanuts', 'dairy', 'chicken'])
    expect(savedProfile.dietaryNotes).toBe('No cilantro')
    expect(getUserProfile(userKey).avoidAllergens).toEqual(['peanuts', 'dairy', 'chicken'])
  })

  it('saves favorites independently for each profile and preserves dietary settings', async () => {
    const recipe = createRecipe({ ...SAMPLE_CORN_CASSEROLE, title: 'Favorite Test' })
    const remix = createRecipe({
      ...SAMPLE_CORN_CASSEROLE,
      title: recipe.title,
      parentRecipeId: recipe.id,
      remixLabel: 'Favorite Remix',
    })
    const first = 'email:favorite-one@example.com'
    const second = 'email:favorite-two@example.com'
    upsertUserProfile(first, {
      displayName: 'One',
      avoidAllergens: ['dairy'],
      dietaryNotes: 'Keep this note',
    })
    expect(setRecipeFavorite(first, remix.id, true, 'One').favoriteRecipeIds).toEqual([recipe.id])
    expect(setRecipeFavorite(first, recipe.id, true, 'One').favoriteRecipeIds).toEqual([recipe.id])
    expect(getUserProfile(first).dietaryNotes).toBe('Keep this note')
    expect(getUserProfile(second).favoriteRecipeIds).toEqual([])
    expect(setRecipeFavorite(second, recipe.id, true, 'Two').favoriteRecipeIds).toEqual([recipe.id])
    expect(upsertUserProfile(first, { avoidAllergens: ['eggs'] }).favoriteRecipeIds).toEqual([recipe.id])

    closeDbForTests()
    expect(getUserProfile(first).favoriteRecipeIds).toEqual([recipe.id])
    expect(setRecipeFavorite(first, recipe.id, false, 'One').favoriteRecipeIds).toEqual([])
    expect(getUserProfile(second).favoriteRecipeIds).toEqual([recipe.id])

    softDeleteRecipe(remix.id)
    softDeleteRecipe(recipe.id)
    expect(listRecipes().some((row) => row.id === recipe.id)).toBe(false)
    restoreDeletedRecipe(recipe.id)
    expect(getUserProfile(second).favoriteRecipeIds).toEqual([recipe.id])
    await permanentlyDeleteRecipe(recipe.id)
    expect(getUserProfile(second).favoriteRecipeIds).toEqual([])
  })

})
