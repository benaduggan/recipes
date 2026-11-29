import crypto from 'node:crypto'
import { nanoid } from 'nanoid'
import { eq, asc, desc, isNull, isNotNull, inArray } from 'drizzle-orm'
import { getDb, getSqlite } from './db'
import {
  recipes,
  ingredients,
  steps,
  tags,
  recipeTags,
  comments,
  photos,
  recipeRevisions,
  appSettings,
} from './db/schema'
import { searchRecipeIdsFts, syncRecipeFts } from './db/fts'
import { deleteUploadFiles } from './media'
import { getAiModel, getDefaultAltitudeFt, getOpenRouterApiKey } from './env'
import { slugify } from '@/lib/utils'
import { SAMPLE_RECIPES } from './db/seed'
import type {
  AppSettings,
  Comment,
  Ingredient,
  LiveHomeContext,
  Photo,
  Recipe,
  RecipeInput,
  RecipeRevision,
  RecipeSnapshot,
  RecipeSummary,
  RecipeType,
  Step,
  Tag,
} from '@/lib/types'

function normalizeRecipeType(raw: string | null | undefined): RecipeType {
  return raw === 'drink' ? 'drink' : 'food'
}

function normalizeTagName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function nowIso(): string {
  return new Date().toISOString()
}

function mapIngredientRow(row: typeof ingredients.$inferSelect): Ingredient {
  return {
    id: row.id,
    recipeId: row.recipeId,
    sortOrder: row.sortOrder,
    sectionHeader: row.sectionHeader,
    quantity: row.quantity,
    quantityMax: row.quantityMax,
    unit: row.unit,
    weightGrams: row.weightGrams,
    weightIsEstimated: Boolean(row.weightIsEstimated),
    name: row.name,
    note: row.note,
    badge: row.badge,
    altitudeNote: row.altitudeNote,
  }
}

function mapStepRow(row: typeof steps.$inferSelect): Step {
  return {
    id: row.id,
    recipeId: row.recipeId,
    sortOrder: row.sortOrder,
    sectionHeader: row.sectionHeader,
    body: row.body,
  }
}

function mapPhotoRow(row: typeof photos.$inferSelect): Photo {
  return {
    id: row.id,
    recipeId: row.recipeId,
    commentId: row.commentId,
    filePath: row.filePath,
    thumbPath: row.thumbPath,
    caption: row.caption,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt,
  }
}

function createRecipeId(title: string): string {
  const base = slugify(title) || 'recipe'
  return `${base}-${nanoid(6).toLowerCase()}`
}

function generateCryptoShareToken(): string {
  // 18 random bytes -> 24 URL-safe base64url chars
  return crypto.randomBytes(18).toString('base64url')
}

export function getAppSettings(): AppSettings {
  const db = getDb()
  const rows = db.select().from(appSettings).all()
  const map = new Map(rows.map((r) => [r.key, r.value]))
  const parsed = map.has('default_altitude_ft') ? Number(map.get('default_altitude_ft')) : NaN
  const defaultAltitudeFt =
    Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : getDefaultAltitudeFt()
  const altitudeDefaultOn = map.get('altitude_default_on') === '1'

  return {
    defaultAltitudeFt,
    altitudeDefaultOn,
    aiConfigured: Boolean(getOpenRouterApiKey()),
    aiModel: getAiModel(),
  }
}

export function updateAppSettings(input: {
  defaultAltitudeFt?: number
  altitudeDefaultOn?: boolean
}): AppSettings {
  const db = getDb()
  if (input.defaultAltitudeFt !== undefined) {
    const clamped = Math.max(0, Math.min(20000, Math.round(input.defaultAltitudeFt)))
    db.insert(appSettings)
      .values({ key: 'default_altitude_ft', value: String(clamped) })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: String(clamped) },
      })
      .run()
  }
  if (input.altitudeDefaultOn !== undefined) {
    db.insert(appSettings)
      .values({ key: 'altitude_default_on', value: input.altitudeDefaultOn ? '1' : '0' })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: input.altitudeDefaultOn ? '1' : '0' },
      })
      .run()
  }
  return getAppSettings()
}

export function listAllTags(recipeType?: RecipeType): Tag[] {
  const sqlite = getSqlite()
  if (recipeType) {
    const rows = sqlite
      .prepare(
        `SELECT t.id, t.name, COUNT(DISTINCT r.id) AS usage_count
         FROM tags t
         INNER JOIN recipe_tags rt ON rt.tag_id = t.id
         INNER JOIN recipes r ON r.id = rt.recipe_id AND r.deleted_at IS NULL AND r.recipe_type = ?
         GROUP BY t.id, t.name
         ORDER BY usage_count DESC, t.name ASC`,
      )
      .all(recipeType) as Array<{ id: string; name: string }>
    return rows.map((r) => ({ id: r.id, name: r.name }))
  }
  const rows = sqlite
    .prepare(
      `SELECT t.id, t.name, COUNT(DISTINCT r.id) AS usage_count
       FROM tags t
       LEFT JOIN recipe_tags rt ON rt.tag_id = t.id
       LEFT JOIN recipes r ON r.id = rt.recipe_id AND r.deleted_at IS NULL
       GROUP BY t.id, t.name
       ORDER BY usage_count DESC, t.name ASC`,
    )
    .all() as Array<{ id: string; name: string }>
  return rows.map((r) => ({ id: r.id, name: r.name }))
}

/**
 * Automatically populates the starter sample recipes once on a brand-new empty DB.
 * Guarded by app_settings('sample_recipes_seeded') so deleting them later won't resurrect them.
 */
export function ensureSampleRecipesSeeded(): void {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return
  const db = getDb()
  const flag = db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'sample_recipes_seeded'))
    .get()
  if (flag?.value === '1') return

  const sqlite = getSqlite()
  const existingCount = (
    sqlite.prepare('SELECT COUNT(*) AS cnt FROM recipes').get() as { cnt: number }
  ).cnt

  if (existingCount === 0) {
    for (const sample of SAMPLE_RECIPES) {
      createRecipe(sample)
    }
  }

  db.insert(appSettings)
    .values({ key: 'sample_recipes_seeded', value: '1' })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: '1' },
    })
    .run()
}

export type RecipeSort = 'recent' | 'cooked' | 'alpha'

export function listRecipes(options?: {
  q?: string
  tags?: string[]
  recipeType?: RecipeType
  sort?: RecipeSort
}): RecipeSummary[] {
  ensureSampleRecipesSeeded()
  const db = getDb()
  const sqlite = getSqlite()

  let matchingIds: string[] | null = null
  const query = options?.q?.trim()
  if (query) {
    matchingIds = searchRecipeIdsFts(sqlite, query)
    if (matchingIds.length === 0) return []
  }

  let recipeRows = matchingIds
    ? db
        .select()
        .from(recipes)
        .where(inArray(recipes.id, matchingIds))
        .all()
        .filter((r) => !r.deletedAt)
    : db.select().from(recipes).where(isNull(recipes.deletedAt)).all()

  if (options?.recipeType) {
    recipeRows = recipeRows.filter(
      (r) => normalizeRecipeType(r.recipeType) === options.recipeType,
    )
  }

  if (recipeRows.length === 0) return []

  const recipeIds = recipeRows.map((r) => r.id)

  // Fetch tags for all returned recipes
  const tagJoins = db
    .select({
      recipeId: recipeTags.recipeId,
      id: tags.id,
      name: tags.name,
    })
    .from(recipeTags)
    .innerJoin(tags, eq(recipeTags.tagId, tags.id))
    .where(inArray(recipeTags.recipeId, recipeIds))
    .all()

  const tagsByRecipe = new Map<string, Tag[]>()
  for (const row of tagJoins) {
    const arr = tagsByRecipe.get(row.recipeId) ?? []
    arr.push({ id: row.id, name: row.name })
    tagsByRecipe.set(row.recipeId, arr)
  }

  // Filter by selected tags (AND semantics)
  const filterTags = (options?.tags ?? [])
    .map(normalizeTagName)
    .filter(Boolean)
  if (filterTags.length > 0) {
    recipeRows = recipeRows.filter((r) => {
      const rTags = new Set((tagsByRecipe.get(r.id) ?? []).map((t) => t.name))
      return filterTags.every((t) => rTags.has(t))
    })
    if (recipeRows.length === 0) return []
  }

  const filteredIds = recipeRows.map((r) => r.id)

  // Fetch hero / first gallery photo for cards
  const photoRows = db
    .select()
    .from(photos)
    .where(inArray(photos.recipeId, filteredIds))
    .orderBy(asc(photos.createdAt))
    .all()

  const photoById = new Map<string, Photo>()
  const firstGalleryPhotoByRecipe = new Map<string, Photo>()
  for (const p of photoRows) {
    const mapped = mapPhotoRow(p)
    photoById.set(p.id, mapped)
    if (!p.commentId && !firstGalleryPhotoByRecipe.has(p.recipeId)) {
      firstGalleryPhotoByRecipe.set(p.recipeId, mapped)
    }
  }

  // Fetch comment counts and latest comment timestamp
  const commentStats = sqlite
    .prepare(
      `SELECT recipe_id, COUNT(*) AS cnt, MAX(created_at) AS last_at
       FROM comments
       WHERE recipe_id IN (${filteredIds.map(() => '?').join(',')})
       GROUP BY recipe_id`,
    )
    .all(...filteredIds) as Array<{
    recipe_id: string
    cnt: number
    last_at: string | null
  }>

  const commentStatsMap = new Map(
    commentStats.map((c) => [c.recipe_id, { count: c.cnt, lastAt: c.last_at }]),
  )

  const summaries: RecipeSummary[] = recipeRows.map((r) => {
    const hero =
      (r.heroPhotoId ? photoById.get(r.heroPhotoId) : undefined) ??
      firstGalleryPhotoByRecipe.get(r.id) ??
      null
    const cStats = commentStatsMap.get(r.id)
    return {
      id: r.id,
      recipeType: normalizeRecipeType(r.recipeType),
      title: r.title,
      description: r.description,
      servings: r.servings,
      servingsUnit: r.servingsUnit,
      prepTimeMin: r.prepTimeMin,
      cookTimeMin: r.cookTimeMin,
      ovenTempF: r.ovenTempF,
      panSize: r.panSize,
      altitudeEnabled: Boolean(r.altitudeEnabled),
      heroPhoto: hero,
      tags: (tagsByRecipe.get(r.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      commentCount: cStats?.count ?? 0,
      lastCommentAt: cStats?.lastAt ?? null,
      createdBy: r.createdBy,
      updatedBy: r.updatedBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      deletedAt: r.deletedAt,
    }
  })

  // Sort results
  const sort = options?.sort ?? 'recent'
  if (query && matchingIds && !options?.sort) {
    const order = new Map(matchingIds.map((id, i) => [id, i]))
    summaries.sort((a, b) => (order.get(a.id) ?? 9999) - (order.get(b.id) ?? 9999))
  } else if (sort === 'alpha') {
    summaries.sort((a, b) => a.title.localeCompare(b.title))
  } else if (sort === 'cooked') {
    summaries.sort((a, b) => {
      const aDate = a.lastCommentAt ?? a.updatedAt
      const bDate = b.lastCommentAt ?? b.updatedAt
      return bDate.localeCompare(aDate)
    })
  } else {
    summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  return summaries
}

export function listDeletedRecipes(): RecipeSummary[] {
  const db = getDb()
  const deletedRows = db
    .select()
    .from(recipes)
    .where(isNotNull(recipes.deletedAt))
    .orderBy(desc(recipes.deletedAt))
    .all()

  return deletedRows.map((r) => ({
    id: r.id,
    recipeType: normalizeRecipeType(r.recipeType),
    title: r.title,
    description: r.description,
    servings: r.servings,
    servingsUnit: r.servingsUnit,
    prepTimeMin: r.prepTimeMin,
    cookTimeMin: r.cookTimeMin,
    ovenTempF: r.ovenTempF,
    panSize: r.panSize,
    altitudeEnabled: Boolean(r.altitudeEnabled),
    heroPhoto: null,
    tags: [],
    commentCount: 0,
    lastCommentAt: null,
    createdBy: r.createdBy,
    updatedBy: r.updatedBy,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt: r.deletedAt,
  }))
}

export function getRecipeById(
  id: string,
  options?: { includeDeleted?: boolean },
): Recipe | null {
  const db = getDb()
  const row = db.select().from(recipes).where(eq(recipes.id, id)).get()
  if (!row) return null
  if (row.deletedAt && !options?.includeDeleted) return null

  return hydrateRecipe(row, { includeComments: true })
}

/**
 * Strictly scoped loader for public share pages (/share/:token).
 * Never returns deleted recipes, comments, or comment-attached photos.
 */
export function getRecipeByShareToken(token: string): Recipe | null {
  if (!token || token.length < 10) return null
  const db = getDb()
  const row = db.select().from(recipes).where(eq(recipes.shareToken, token)).get()
  if (!row || row.deletedAt) return null

  return hydrateRecipe(row, { includeComments: false })
}

/**
 * Strictly scoped photo lookup for /api/share-media/:token/:photoId.
 * Returns photo ONLY if token matches an active recipe, photo belongs to it,
 * AND photo is NOT a comment photo (unless explicitly promoted to hero? No, PRD says
 * "comment photos and other recipes' photos return 404").
 */
export function getScopedSharePhoto(token: string, photoId: string): Photo | null {
  if (!token || !photoId) return null
  const db = getDb()
  const recipe = db.select().from(recipes).where(eq(recipes.shareToken, token)).get()
  if (!recipe || recipe.deletedAt) return null

  const photo = db.select().from(photos).where(eq(photos.id, photoId)).get()
  if (!photo || photo.recipeId !== recipe.id) return null
  // Comment photos are private unless they are the recipe's own non-comment gallery/hero photo
  if (photo.commentId !== null && recipe.heroPhotoId !== photo.id) return null

  return mapPhotoRow(photo)
}

function hydrateRecipe(
  row: typeof recipes.$inferSelect,
  options: { includeComments: boolean },
): Recipe {
  const db = getDb()

  const ingRows = db
    .select()
    .from(ingredients)
    .where(eq(ingredients.recipeId, row.id))
    .orderBy(asc(ingredients.sortOrder))
    .all()

  const stepRows = db
    .select()
    .from(steps)
    .where(eq(steps.recipeId, row.id))
    .orderBy(asc(steps.sortOrder))
    .all()

  const tagRows = db
    .select({ id: tags.id, name: tags.name })
    .from(recipeTags)
    .innerJoin(tags, eq(recipeTags.tagId, tags.id))
    .where(eq(recipeTags.recipeId, row.id))
    .orderBy(asc(tags.name))
    .all()

  const allPhotos = db
    .select()
    .from(photos)
    .where(eq(photos.recipeId, row.id))
    .orderBy(asc(photos.createdAt))
    .all()
    .map(mapPhotoRow)

  const galleryPhotos = allPhotos.filter(
    (p) => p.commentId === null || p.id === row.heroPhotoId,
  )

  let hydratedComments: Comment[] = []
  if (options.includeComments) {
    const commentRows = db
      .select()
      .from(comments)
      .where(eq(comments.recipeId, row.id))
      .orderBy(asc(comments.createdAt))
      .all()

    const photosByComment = new Map<string, Photo[]>()
    for (const p of allPhotos) {
      if (p.commentId) {
        const arr = photosByComment.get(p.commentId) ?? []
        arr.push(p)
        photosByComment.set(p.commentId, arr)
      }
    }

    hydratedComments = commentRows.map((c) => ({
      id: c.id,
      recipeId: c.recipeId,
      authorName: c.authorName,
      body: c.body,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      photos: photosByComment.get(c.id) ?? [],
    }))
  }

  return {
    id: row.id,
    shareToken: options.includeComments ? row.shareToken : row.shareToken,
    recipeType: normalizeRecipeType(row.recipeType),
    title: row.title,
    description: row.description,
    notes: row.notes,
    servings: row.servings,
    servingsUnit: row.servingsUnit,
    prepTimeMin: row.prepTimeMin,
    cookTimeMin: row.cookTimeMin,
    ovenTempF: row.ovenTempF,
    panSize: row.panSize,
    scalingNotes: row.scalingNotes,
    altitudeEnabled: Boolean(row.altitudeEnabled),
    altitudeTempF: row.altitudeTempF,
    altitudeCookTimeNote: row.altitudeCookTimeNote,
    altitudeNotes: row.altitudeNotes,
    heroPhotoId: row.heroPhotoId,
    sourceUrl: row.sourceUrl,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    ingredients: ingRows.map(mapIngredientRow),
    steps: stepRows.map(mapStepRow),
    tags: tagRows,
    photos: galleryPhotos,
    comments: hydratedComments,
  }
}

function canonicalizeSnapshot(snapshot: RecipeSnapshot): RecipeSnapshot {
  return {
    recipeType: normalizeRecipeType(snapshot.recipeType),
    title: snapshot.title,
    description: snapshot.description || null,
    notes: snapshot.notes || null,
    servings: snapshot.servings,
    servingsUnit: snapshot.servingsUnit || 'servings',
    prepTimeMin: snapshot.prepTimeMin ?? null,
    cookTimeMin: snapshot.cookTimeMin ?? null,
    ovenTempF: snapshot.ovenTempF ?? null,
    panSize: snapshot.panSize || null,
    scalingNotes: snapshot.scalingNotes || null,
    altitudeEnabled: Boolean(snapshot.altitudeEnabled),
    altitudeTempF: snapshot.altitudeTempF ?? null,
    altitudeCookTimeNote: snapshot.altitudeCookTimeNote || null,
    altitudeNotes: snapshot.altitudeNotes || null,
    heroPhotoId: snapshot.heroPhotoId || null,
    sourceUrl: snapshot.sourceUrl || null,
    ingredients: snapshot.ingredients.map((ing, idx) => ({
      sortOrder: idx,
      sectionHeader: ing.sectionHeader || null,
      quantity: ing.quantity ?? null,
      quantityMax: ing.quantityMax ?? null,
      unit: ing.unit || null,
      weightGrams: ing.weightGrams ?? null,
      weightIsEstimated: Boolean(ing.weightIsEstimated),
      name: ing.name,
      note: ing.note || null,
      badge: ing.badge || null,
      altitudeNote: ing.altitudeNote || null,
    })),
    steps: snapshot.steps.map((step, idx) => ({
      sortOrder: idx,
      sectionHeader: step.sectionHeader || null,
      body: step.body,
    })),
    tags: Array.from(new Set(snapshot.tags.map(normalizeTagName).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b),
    ),
  }
}

function buildSnapshot(recipe: Recipe): RecipeSnapshot {
  return canonicalizeSnapshot({
    recipeType: recipe.recipeType,
    title: recipe.title,
    description: recipe.description,
    notes: recipe.notes,
    servings: recipe.servings,
    servingsUnit: recipe.servingsUnit,
    prepTimeMin: recipe.prepTimeMin,
    cookTimeMin: recipe.cookTimeMin,
    ovenTempF: recipe.ovenTempF,
    panSize: recipe.panSize,
    scalingNotes: recipe.scalingNotes,
    altitudeEnabled: recipe.altitudeEnabled,
    altitudeTempF: recipe.altitudeTempF,
    altitudeCookTimeNote: recipe.altitudeCookTimeNote,
    altitudeNotes: recipe.altitudeNotes,
    heroPhotoId: recipe.heroPhotoId,
    sourceUrl: recipe.sourceUrl,
    ingredients: recipe.ingredients.map(({ id: _id, recipeId: _rid, ...rest }) => rest),
    steps: recipe.steps.map(({ id: _id, recipeId: _rid, ...rest }) => rest),
    tags: recipe.tags.map((t) => t.name),
  })
}

function buildSnapshotFromInput(input: RecipeInput, fallbackHeroPhotoId: string | null): RecipeSnapshot {
  return canonicalizeSnapshot({
    recipeType: normalizeRecipeType(input.recipeType),
    title: input.title,
    description: input.description || null,
    notes: input.notes || null,
    servings: input.servings,
    servingsUnit: input.servingsUnit || 'servings',
    prepTimeMin: input.prepTimeMin ?? null,
    cookTimeMin: input.cookTimeMin ?? null,
    ovenTempF: input.ovenTempF ?? null,
    panSize: input.panSize || null,
    scalingNotes: input.scalingNotes || null,
    altitudeEnabled: Boolean(input.altitudeEnabled),
    altitudeTempF: input.altitudeTempF ?? null,
    altitudeCookTimeNote: input.altitudeCookTimeNote || null,
    altitudeNotes: input.altitudeNotes || null,
    heroPhotoId: input.heroPhotoId !== undefined ? input.heroPhotoId || null : fallbackHeroPhotoId,
    sourceUrl: input.sourceUrl || null,
    ingredients: input.ingredients.map((ing, idx) => ({
      sortOrder: idx,
      sectionHeader: ing.sectionHeader || null,
      quantity: ing.quantity ?? null,
      quantityMax: ing.quantityMax ?? null,
      unit: ing.unit || null,
      weightGrams: ing.weightGrams ?? null,
      weightIsEstimated: Boolean(ing.weightIsEstimated),
      name: ing.name,
      note: ing.note || null,
      badge: ing.badge || null,
      altitudeNote: ing.altitudeNote || null,
    })),
    steps: input.steps.map((step, idx) => ({
      sortOrder: idx,
      sectionHeader: step.sectionHeader || null,
      body: step.body,
    })),
    tags: input.tags,
  })
}

function upsertRecipeTags(recipeId: string, rawTags: string[]): void {
  const db = getDb()
  db.delete(recipeTags).where(eq(recipeTags.recipeId, recipeId)).run()

  const uniqueNames = Array.from(
    new Set(rawTags.map(normalizeTagName).filter(Boolean)),
  )

  for (const name of uniqueNames) {
    let existing = db.select().from(tags).where(eq(tags.name, name)).get()
    if (!existing) {
      const id = nanoid(10)
      db.insert(tags).values({ id, name }).run()
      existing = { id, name }
    }
    db.insert(recipeTags)
      .values({ recipeId, tagId: existing.id })
      .onConflictDoNothing()
      .run()
  }
}

export function createRecipe(input: RecipeInput): Recipe {
  const db = getDb()
  const sqlite = getSqlite()
  const id = createRecipeId(input.title)
  const ts = nowIso()

  const tx = sqlite.transaction(() => {
    db.insert(recipes)
      .values({
        id,
        recipeType: normalizeRecipeType(input.recipeType),
        title: input.title,
        description: input.description || null,
        notes: input.notes || null,
        servings: input.servings,
        servingsUnit: input.servingsUnit || 'servings',
        prepTimeMin: input.prepTimeMin ?? null,
        cookTimeMin: input.cookTimeMin ?? null,
        ovenTempF: input.ovenTempF ?? null,
        panSize: input.panSize || null,
        scalingNotes: input.scalingNotes || null,
        altitudeEnabled: input.altitudeEnabled ? 1 : 0,
        altitudeTempF: input.altitudeTempF ?? null,
        altitudeCookTimeNote: input.altitudeCookTimeNote || null,
        altitudeNotes: input.altitudeNotes || null,
        heroPhotoId: input.heroPhotoId || null,
        sourceUrl: input.sourceUrl || null,
        createdBy: input.authorName,
        updatedBy: input.authorName,
        createdAt: ts,
        updatedAt: ts,
      })
      .run()

    input.ingredients.forEach((ing, idx) => {
      db.insert(ingredients)
        .values({
          id: nanoid(12),
          recipeId: id,
          sortOrder: idx,
          sectionHeader: ing.sectionHeader || null,
          quantity: ing.quantity ?? null,
          quantityMax: ing.quantityMax ?? null,
          unit: ing.unit || null,
          weightGrams: ing.weightGrams ?? null,
          weightIsEstimated: ing.weightIsEstimated ? 1 : 0,
          name: ing.name,
          note: ing.note || null,
          badge: ing.badge || null,
          altitudeNote: ing.altitudeNote || null,
        })
        .run()
    })

    input.steps.forEach((step, idx) => {
      db.insert(steps)
        .values({
          id: nanoid(12),
          recipeId: id,
          sortOrder: idx,
          sectionHeader: step.sectionHeader || null,
          body: step.body,
        })
        .run()
    })

    upsertRecipeTags(id, input.tags)
    syncRecipeFts(sqlite, id)
  })

  tx()
  return getRecipeById(id)!
}

export function updateRecipe(id: string, input: RecipeInput): Recipe {
  const db = getDb()
  const sqlite = getSqlite()

  const prior = getRecipeById(id)
  if (!prior) {
    throw new Error(`Recipe not found: ${id}`)
  }

  const priorSnapshot = buildSnapshot(prior)
  const nextSnapshot = buildSnapshotFromInput(input, prior.heroPhotoId)

  // Skip no-op saves so unchanged submits don't create duplicate revisions
  if (JSON.stringify(priorSnapshot) === JSON.stringify(nextSnapshot)) {
    return prior
  }

  const ts = nowIso()

  const tx = sqlite.transaction(() => {
    // 1. Save full prior state snapshot before modifying
    db.insert(recipeRevisions)
      .values({
        id: nanoid(12),
        recipeId: id,
        snapshotJson: JSON.stringify(priorSnapshot),
        editedBy: input.authorName,
        createdAt: ts,
      })
      .run()

    // 2. Update recipe metadata
    db.update(recipes)
      .set({
        recipeType: normalizeRecipeType(input.recipeType),
        title: input.title,
        description: input.description || null,
        notes: input.notes || null,
        servings: input.servings,
        servingsUnit: input.servingsUnit || 'servings',
        prepTimeMin: input.prepTimeMin ?? null,
        cookTimeMin: input.cookTimeMin ?? null,
        ovenTempF: input.ovenTempF ?? null,
        panSize: input.panSize || null,
        scalingNotes: input.scalingNotes || null,
        altitudeEnabled: input.altitudeEnabled ? 1 : 0,
        altitudeTempF: input.altitudeTempF ?? null,
        altitudeCookTimeNote: input.altitudeCookTimeNote || null,
        altitudeNotes: input.altitudeNotes || null,
        heroPhotoId: input.heroPhotoId !== undefined ? input.heroPhotoId || null : prior.heroPhotoId,
        sourceUrl: input.sourceUrl || null,
        updatedBy: input.authorName,
        updatedAt: ts,
      })
      .where(eq(recipes.id, id))
      .run()

    // 3. Replace ingredients
    db.delete(ingredients).where(eq(ingredients.recipeId, id)).run()
    input.ingredients.forEach((ing, idx) => {
      db.insert(ingredients)
        .values({
          id: nanoid(12),
          recipeId: id,
          sortOrder: idx,
          sectionHeader: ing.sectionHeader || null,
          quantity: ing.quantity ?? null,
          quantityMax: ing.quantityMax ?? null,
          unit: ing.unit || null,
          weightGrams: ing.weightGrams ?? null,
          weightIsEstimated: ing.weightIsEstimated ? 1 : 0,
          name: ing.name,
          note: ing.note || null,
          badge: ing.badge || null,
          altitudeNote: ing.altitudeNote || null,
        })
        .run()
    })

    // 4. Replace steps
    db.delete(steps).where(eq(steps.recipeId, id)).run()
    input.steps.forEach((step, idx) => {
      db.insert(steps)
        .values({
          id: nanoid(12),
          recipeId: id,
          sortOrder: idx,
          sectionHeader: step.sectionHeader || null,
          body: step.body,
        })
        .run()
    })

    // 5. Update tags & FTS
    upsertRecipeTags(id, input.tags)
    syncRecipeFts(sqlite, id)
  })

  tx()
  return getRecipeById(id)!
}

export function listRecipeRevisions(recipeId: string): RecipeRevision[] {
  const db = getDb()
  return db
    .select()
    .from(recipeRevisions)
    .where(eq(recipeRevisions.recipeId, recipeId))
    .orderBy(desc(recipeRevisions.createdAt))
    .all()
}

export function restoreRecipeRevision(
  recipeId: string,
  revisionId: string,
  restoredBy: string,
): Recipe {
  const db = getDb()
  const rev = db
    .select()
    .from(recipeRevisions)
    .where(eq(recipeRevisions.id, revisionId))
    .get()
  if (!rev || rev.recipeId !== recipeId) {
    throw new Error('Revision not found')
  }

  const snapshot = JSON.parse(rev.snapshotJson) as RecipeSnapshot
  return updateRecipe(recipeId, {
    recipeType: normalizeRecipeType(snapshot.recipeType),
    title: snapshot.title,
    description: snapshot.description,
    notes: snapshot.notes ?? null,
    servings: snapshot.servings,
    servingsUnit: snapshot.servingsUnit,
    prepTimeMin: snapshot.prepTimeMin,
    cookTimeMin: snapshot.cookTimeMin,
    ovenTempF: snapshot.ovenTempF,
    panSize: snapshot.panSize,
    scalingNotes: snapshot.scalingNotes,
    altitudeEnabled: snapshot.altitudeEnabled,
    altitudeTempF: snapshot.altitudeTempF,
    altitudeCookTimeNote: snapshot.altitudeCookTimeNote,
    altitudeNotes: snapshot.altitudeNotes,
    heroPhotoId: snapshot.heroPhotoId,
    sourceUrl: snapshot.sourceUrl,
    authorName: restoredBy,
    ingredients: snapshot.ingredients.map((ing, idx) => ({
      ...ing,
      sortOrder: idx,
    })),
    steps: snapshot.steps.map((s, idx) => ({
      ...s,
      sortOrder: idx,
    })),
    tags: snapshot.tags,
  })
}

export function softDeleteRecipe(id: string, deletedBy?: string): void {
  const db = getDb()
  const sqlite = getSqlite()
  const ts = nowIso()

  db.update(recipes)
    .set({
      deletedAt: ts,
      updatedAt: ts,
      ...(deletedBy ? { updatedBy: deletedBy } : {}),
    })
    .where(eq(recipes.id, id))
    .run()

  syncRecipeFts(sqlite, id)
}

export function restoreDeletedRecipe(id: string): Recipe {
  const db = getDb()
  const sqlite = getSqlite()
  const ts = nowIso()

  db.update(recipes)
    .set({ deletedAt: null, updatedAt: ts })
    .where(eq(recipes.id, id))
    .run()

  syncRecipeFts(sqlite, id)
  const restored = getRecipeById(id)
  if (!restored) throw new Error('Recipe not found')
  return restored
}

export async function permanentlyDeleteRecipe(id: string): Promise<void> {
  const db = getDb()
  const sqlite = getSqlite()

  const photoRows = db
    .select()
    .from(photos)
    .where(eq(photos.recipeId, id))
    .all()

  db.delete(recipes).where(eq(recipes.id, id)).run()
  sqlite.prepare('DELETE FROM recipes_fts WHERE recipe_id = ?').run(id)

  for (const p of photoRows) {
    await deleteUploadFiles(p.filePath, p.thumbPath)
  }
}

export function generateShareToken(recipeId: string): string {
  const db = getDb()
  const existing = db.select().from(recipes).where(eq(recipes.id, recipeId)).get()
  if (!existing || existing.deletedAt) throw new Error('Recipe not found')

  const token = generateCryptoShareToken()
  db.update(recipes)
    .set({ shareToken: token, updatedAt: nowIso() })
    .where(eq(recipes.id, recipeId))
    .run()
  return token
}

export function revokeShareToken(recipeId: string): void {
  const db = getDb()
  db.update(recipes)
    .set({ shareToken: null, updatedAt: nowIso() })
    .where(eq(recipes.id, recipeId))
    .run()
}

export function addPhotoRecord(input: {
  recipeId: string
  commentId?: string | null
  filePath: string
  thumbPath: string
  caption?: string | null
  uploadedBy: string
  setAsHero?: boolean
}): Photo {
  const db = getDb()
  const id = nanoid(12)
  const ts = nowIso()

  db.insert(photos)
    .values({
      id,
      recipeId: input.recipeId,
      commentId: input.commentId ?? null,
      filePath: input.filePath,
      thumbPath: input.thumbPath,
      caption: input.caption || null,
      uploadedBy: input.uploadedBy,
      createdAt: ts,
    })
    .run()

  if (input.setAsHero) {
    db.update(recipes)
      .set({ heroPhotoId: id, updatedAt: ts })
      .where(eq(recipes.id, input.recipeId))
      .run()
  }

  return mapPhotoRow(db.select().from(photos).where(eq(photos.id, id)).get()!)
}

export async function deletePhoto(photoId: string): Promise<void> {
  const db = getDb()
  const row = db.select().from(photos).where(eq(photos.id, photoId)).get()
  if (!row) return

  // Clear heroPhotoId if this was the hero photo
  db.update(recipes)
    .set({ heroPhotoId: null })
    .where(eq(recipes.heroPhotoId, photoId))
    .run()

  db.delete(photos).where(eq(photos.id, photoId)).run()
  await deleteUploadFiles(row.filePath, row.thumbPath)
}

export function promotePhotoToHero(recipeId: string, photoId: string): void {
  const db = getDb()
  const photo = db.select().from(photos).where(eq(photos.id, photoId)).get()
  if (!photo || photo.recipeId !== recipeId) {
    throw new Error('Photo does not belong to this recipe')
  }
  db.update(recipes)
    .set({ heroPhotoId: photoId, updatedAt: nowIso() })
    .where(eq(recipes.id, recipeId))
    .run()
}

export function createComment(input: {
  recipeId: string
  authorName: string
  body: string
  photoIds?: string[]
}): Comment {
  const db = getDb()
  const recipe = db.select().from(recipes).where(eq(recipes.id, input.recipeId)).get()
  if (!recipe || recipe.deletedAt) throw new Error('Recipe not found')

  const id = nanoid(12)
  const ts = nowIso()
  db.insert(comments)
    .values({
      id,
      recipeId: input.recipeId,
      authorName: input.authorName.trim(),
      body: input.body.trim(),
      createdAt: ts,
      updatedAt: ts,
    })
    .run()

  if (input.photoIds && input.photoIds.length > 0) {
    for (const pid of input.photoIds.slice(0, 4)) {
      db.update(photos)
        .set({ commentId: id })
        .where(eq(photos.id, pid))
        .run()
    }
  }

  const attachedPhotos = db
    .select()
    .from(photos)
    .where(eq(photos.commentId, id))
    .all()
    .map(mapPhotoRow)

  return {
    id,
    recipeId: input.recipeId,
    authorName: input.authorName.trim(),
    body: input.body.trim(),
    createdAt: ts,
    updatedAt: ts,
    photos: attachedPhotos,
  }
}

export function updateComment(input: {
  commentId: string
  body: string
  authorName?: string
}): Comment {
  const db = getDb()
  const existing = db
    .select()
    .from(comments)
    .where(eq(comments.id, input.commentId))
    .get()
  if (!existing) throw new Error('Comment not found')

  const ts = nowIso()
  db.update(comments)
    .set({
      body: input.body.trim(),
      ...(input.authorName?.trim() ? { authorName: input.authorName.trim() } : {}),
      updatedAt: ts,
    })
    .where(eq(comments.id, input.commentId))
    .run()

  const attachedPhotos = db
    .select()
    .from(photos)
    .where(eq(photos.commentId, input.commentId))
    .all()
    .map(mapPhotoRow)

  return {
    id: existing.id,
    recipeId: existing.recipeId,
    authorName: input.authorName?.trim() || existing.authorName,
    body: input.body.trim(),
    createdAt: existing.createdAt,
    updatedAt: ts,
    photos: attachedPhotos,
  }
}

export async function deleteComment(commentId: string): Promise<void> {
  const db = getDb()
  const attachedPhotos = db
    .select()
    .from(photos)
    .where(eq(photos.commentId, commentId))
    .all()

  // Preserve any photo that was promoted to the recipe's hero photo by detaching it from the comment
  for (const p of attachedPhotos) {
    const heroMatch = db
      .select()
      .from(recipes)
      .where(eq(recipes.heroPhotoId, p.id))
      .get()
    if (heroMatch) {
      db.update(photos)
        .set({ commentId: null })
        .where(eq(photos.id, p.id))
        .run()
    } else {
      await deleteUploadFiles(p.filePath, p.thumbPath)
    }
  }

  db.delete(comments).where(eq(comments.id, commentId)).run()
}

export function getHomeContextForAi(): LiveHomeContext {
  const db = getDb()
  const settings = getAppSettings()
  const allRecipes = db
    .select({ id: recipes.id, recipeType: recipes.recipeType, title: recipes.title })
    .from(recipes)
    .where(isNull(recipes.deletedAt))
    .orderBy(desc(recipes.updatedAt))
    .limit(100)
    .all()

  if (allRecipes.length === 0) {
    return { kind: 'home', altitudeFt: settings.defaultAltitudeFt, recipes: [] }
  }

  const ids = allRecipes.map((r) => r.id)
  const tagJoins = db
    .select({ recipeId: recipeTags.recipeId, name: tags.name })
    .from(recipeTags)
    .innerJoin(tags, eq(recipeTags.tagId, tags.id))
    .where(inArray(recipeTags.recipeId, ids))
    .all()

  const ingRows = db
    .select({ recipeId: ingredients.recipeId, name: ingredients.name })
    .from(ingredients)
    .where(inArray(ingredients.recipeId, ids))
    .orderBy(asc(ingredients.sortOrder))
    .all()

  const tagsMap = new Map<string, string[]>()
  for (const row of tagJoins) {
    const arr = tagsMap.get(row.recipeId) ?? []
    arr.push(row.name)
    tagsMap.set(row.recipeId, arr)
  }

  const ingMap = new Map<string, string[]>()
  for (const row of ingRows) {
    const arr = ingMap.get(row.recipeId) ?? []
    if (arr.length < 12) arr.push(row.name)
    ingMap.set(row.recipeId, arr)
  }

  return {
    kind: 'home',
    altitudeFt: settings.defaultAltitudeFt,
    recipes: allRecipes.map((r) => ({
      id: r.id,
      recipeType: normalizeRecipeType(r.recipeType),
      title: r.title,
      tags: tagsMap.get(r.id) ?? [],
      keyIngredients: ingMap.get(r.id) ?? [],
    })),
  }
}
