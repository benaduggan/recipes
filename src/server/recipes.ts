import crypto from 'node:crypto'
import { nanoid } from 'nanoid'
import { and, eq, asc, desc, isNull, isNotNull, inArray } from 'drizzle-orm'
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
  appFeedback,
  userProfiles,
  userFavorites,
} from './db/schema'
import { searchRecipeIdsFts, syncRecipeFts } from './db/fts'
import { deleteUploadFiles } from './media'
import { getAiModel, getDefaultAltitudeFt, getOpenRouterApiKey } from './env'
import { normalizeAllergens, type AllergenKey } from '@/lib/allergens'
import { slugify } from '@/lib/utils'
import { SAMPLE_RECIPES } from './db/seed'
import type {
  AppFeedback,
  AppSettings,
  Comment,
  FeedbackCategory,
  FeedbackStatus,
  Ingredient,
  LiveHomeContext,
  Photo,
  Recipe,
  RecipeInput,
  RecipeRevision,
  RecipeSnapshot,
  RecipeSummary,
  RecipeType,
  RemixTabSummary,
  Step,
  Tag,
  UserProfile,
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

function parseAllergensColumn(raw: string | null | undefined): AllergenKey[] {
  return normalizeAllergens(raw)
}

export function getUserProfile(userKey: string): UserProfile {
  const db = getDb()
  const row = db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userKey, userKey))
    .get()
  if (!row) {
    return {
      userKey,
      favoriteRecipeIds: [],
      displayName: null,
      avoidAllergens: [],
      dietaryNotes: null,
      updatedAt: null,
    }
  }
  return {
    userKey: row.userKey,
    favoriteRecipeIds: db.select({ id: userFavorites.recipeId }).from(userFavorites)
      .where(eq(userFavorites.userKey, userKey)).all().map((favorite) => favorite.id),
    displayName: row.displayName,
    avoidAllergens: parseAllergensColumn(row.avoidAllergens),
    dietaryNotes: row.dietaryNotes,
    updatedAt: row.updatedAt,
  }
}

export function upsertUserProfile(
  userKey: string,
  input: {
    displayName?: string | null
    avoidAllergens: AllergenKey[]
    dietaryNotes?: string | null
  },
): UserProfile {
  const db = getDb()
  const ts = nowIso()
  const cleanAllergens = normalizeAllergens(input.avoidAllergens)
  const cleanNotes = input.dietaryNotes?.trim().slice(0, 500) || null
  const cleanDisplayName = input.displayName?.trim().slice(0, 80) || null

  db.insert(userProfiles)
    .values({
      userKey,
      displayName: cleanDisplayName,
      avoidAllergens: JSON.stringify(cleanAllergens),
      dietaryNotes: cleanNotes,
      updatedAt: ts,
    })
    .onConflictDoUpdate({
      target: userProfiles.userKey,
      set: {
        ...(input.displayName !== undefined ? { displayName: cleanDisplayName } : {}),
        avoidAllergens: JSON.stringify(cleanAllergens),
        dietaryNotes: cleanNotes,
        updatedAt: ts,
      },
    })
    .run()

  return getUserProfile(userKey)
}

export function setRecipeFavorite(
  userKey: string,
  recipeId: string,
  favorite: boolean,
  displayName: string,
): UserProfile {
  const db = getDb()
  db.transaction((tx) => {
    const recipe = tx.select().from(recipes).where(eq(recipes.id, recipeId)).get()
    if (!recipe || recipe.deletedAt) throw new Error('Recipe not found')
    const rootId = recipe.parentRecipeId ?? recipe.id
    if (favorite) {
      tx.insert(userProfiles).values({ userKey, displayName, updatedAt: nowIso() })
        .onConflictDoNothing().run()
      tx.insert(userFavorites).values({ userKey, recipeId: rootId })
        .onConflictDoNothing().run()
    } else {
      tx.delete(userFavorites).where(and(
        eq(userFavorites.userKey, userKey),
        eq(userFavorites.recipeId, rootId),
      )).run()
    }
  })
  return getUserProfile(userKey)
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
  excludeAllergens?: string[]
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

  const rankById = new Map(matchingIds?.map((id, rank) => [id, rank]))
  if (matchingIds) {
    recipeRows.sort((a, b) => rankById.get(a.id)! - rankById.get(b.id)!)
  }

  if (options?.recipeType) {
    recipeRows = recipeRows.filter(
      (r) => normalizeRecipeType(r.recipeType) === options.recipeType,
    )
  }

  const excludedAllergens = new Set(normalizeAllergens(options?.excludeAllergens ?? []))
  if (excludedAllergens.size > 0) {
    recipeRows = recipeRows.filter(
      (r) => !parseAllergensColumn(r.allergens).some((a) => excludedAllergens.has(a)),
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

  // Remixes stay hidden from the main list; search/tag/allergen hits on a remix roll up to its root parent card.
  const hasSearchOrTagFilter = Boolean(
    query || filterTags.length > 0 || excludedAllergens.size > 0,
  )
  const rankByRoot = new Map<string, number>()
  const rootById = new Map<string, typeof recipes.$inferSelect>()
  const directlyMatchedRootIds = new Set<string>()
  const matchedRemixByRoot = new Map<string, { id: string; remixLabel: string }>()
  const missingParentIds = new Set<string>()

  for (const r of recipeRows) {
    const rootId = r.parentRecipeId ?? r.id
    const rank = rankById.get(r.id)
    if (rank !== undefined && !rankByRoot.has(rootId)) rankByRoot.set(rootId, rank)
    if (!r.parentRecipeId) {
      rootById.set(r.id, r)
      directlyMatchedRootIds.add(r.id)
    } else if (hasSearchOrTagFilter) {
      if (!matchedRemixByRoot.has(r.parentRecipeId)) {
        matchedRemixByRoot.set(r.parentRecipeId, {
          id: r.id,
          remixLabel: r.remixLabel || `${r.createdBy}'s Remix`,
        })
      }
      if (!rootById.has(r.parentRecipeId)) {
        missingParentIds.add(r.parentRecipeId)
      }
    }
  }

  if (missingParentIds.size > 0) {
    const parentRows = db
      .select()
      .from(recipes)
      .where(inArray(recipes.id, Array.from(missingParentIds)))
      .all()
      .filter(
        (p) =>
          !p.deletedAt &&
          !p.parentRecipeId &&
          (!options?.recipeType || normalizeRecipeType(p.recipeType) === options.recipeType),
      )

    for (const p of parentRows) {
      rootById.set(p.id, p)
    }

    // Fetch tags for newly rolled-up parents so their cards display tags cleanly
    const addedParentIds = parentRows.map((p) => p.id)
    if (addedParentIds.length > 0) {
      const extraTagJoins = db
        .select({
          recipeId: recipeTags.recipeId,
          id: tags.id,
          name: tags.name,
        })
        .from(recipeTags)
        .innerJoin(tags, eq(recipeTags.tagId, tags.id))
        .where(inArray(recipeTags.recipeId, addedParentIds))
        .all()
      for (const row of extraTagJoins) {
        const arr = tagsByRecipe.get(row.recipeId) ?? []
        if (!arr.some((t) => t.id === row.id)) {
          arr.push({ id: row.id, name: row.name })
          tagsByRecipe.set(row.recipeId, arr)
        }
      }
    }
  }

  const rootRows = Array.from(rootById.values())
  if (rootRows.length === 0) return []

  const filteredIds = rootRows.map((r) => r.id)

  // Count active (non-deleted) remixes per root recipe and map remix -> root for shared comment counts
  const activeRemixCounts = sqlite
    .prepare(
      `SELECT id, parent_recipe_id
       FROM recipes
       WHERE deleted_at IS NULL AND parent_recipe_id IN (${filteredIds.map(() => '?').join(',')})`,
    )
    .all(...filteredIds) as Array<{ id: string; parent_recipe_id: string }>

  const remixCountByRoot = new Map<string, number>()
  const familyRootById = new Map<string, string>()
  for (const id of filteredIds) familyRootById.set(id, id)
  for (const r of activeRemixCounts) {
    remixCountByRoot.set(r.parent_recipe_id, (remixCountByRoot.get(r.parent_recipe_id) ?? 0) + 1)
    familyRootById.set(r.id, r.parent_recipe_id)
  }

  const familyIds = Array.from(familyRootById.keys())

  // Fetch hero / first gallery photo for root cards
  const photoRows = db
    .select()
    .from(photos)
    .where(inArray(photos.recipeId, familyIds))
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

  // Fetch ingredients for card hover previews
  const ingredientRows = db
    .select()
    .from(ingredients)
    .where(inArray(ingredients.recipeId, filteredIds))
    .orderBy(asc(ingredients.sortOrder))
    .all()

  const ingredientsByRecipe = new Map<string, Ingredient[]>()
  for (const ing of ingredientRows) {
    const arr = ingredientsByRecipe.get(ing.recipeId) ?? []
    arr.push(mapIngredientRow(ing))
    ingredientsByRecipe.set(ing.recipeId, arr)
  }

  // Aggregate comment counts across the whole recipe family (root + its remixes)
  const commentStats = sqlite
    .prepare(
      `SELECT recipe_id, COUNT(*) AS cnt, MAX(created_at) AS last_at
       FROM comments
       WHERE recipe_id IN (${familyIds.map(() => '?').join(',')})
       GROUP BY recipe_id`,
    )
    .all(...familyIds) as Array<{
    recipe_id: string
    cnt: number
    last_at: string | null
  }>

  const commentStatsMap = new Map<string, { count: number; lastAt: string | null }>()
  for (const c of commentStats) {
    const rootId = familyRootById.get(c.recipe_id) ?? c.recipe_id
    const prev = commentStatsMap.get(rootId)
    if (!prev) {
      commentStatsMap.set(rootId, { count: c.cnt, lastAt: c.last_at })
    } else {
      const latest =
        prev.lastAt && c.last_at
          ? prev.lastAt > c.last_at
            ? prev.lastAt
            : c.last_at
          : prev.lastAt || c.last_at
      commentStatsMap.set(rootId, { count: prev.count + c.cnt, lastAt: latest })
    }
  }

  const summaries: RecipeSummary[] = rootRows.map((r) => {
    const hero =
      (r.heroPhotoId ? photoById.get(r.heroPhotoId) : undefined) ??
      firstGalleryPhotoByRecipe.get(r.id) ??
      null
    const cStats = commentStatsMap.get(r.id)
    // Only attach matchedRemix when a search/tag filter matched a remix rather than the root itself
    const directRootMatch = !hasSearchOrTagFilter || directlyMatchedRootIds.has(r.id)
    const matchedRemix = !directRootMatch ? matchedRemixByRoot.get(r.id) ?? null : null

    return {
      id: r.id,
      parentRecipeId: null,
      remixLabel: r.remixLabel,
      remixCount: remixCountByRoot.get(r.id) ?? 0,
      matchedRemix,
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
      ingredients: ingredientsByRecipe.get(r.id) ?? [],
      tags: (tagsByRecipe.get(r.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      allergens: parseAllergensColumn(r.allergens),
      allergensReviewed: Boolean(r.allergensReviewed),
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
  if (query && matchingIds) {
    summaries.sort((a, b) => rankByRoot.get(a.id)! - rankByRoot.get(b.id)!)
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
    parentRecipeId: r.parentRecipeId,
    remixLabel: r.remixLabel,
    remixCount: 0,
    matchedRemix: null,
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
    ingredients: [],
    tags: [],
    allergens: parseAllergensColumn(r.allergens),
    allergensReviewed: Boolean(r.allergensReviewed),
    commentCount: 0,
    lastCommentAt: null,
    createdBy: r.createdBy,
    updatedBy: r.updatedBy,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt: r.deletedAt,
  }))
}

export interface RecipeFamilyBundle {
  rootRecipe: Recipe
  activeRecipe: Recipe
  remixes: RemixTabSummary[]
  sharedComments: Comment[]
  fallbackHeroPhoto: Photo | null
}

/**
 * Loads a recipe family bundle (root Original, active Original or Remix, sibling remix tabs,
 * shared chronological comments tagged with remix labels, and parent hero photo fallback).
 */
export function getRecipeFamilyBundle(
  recipeOrRemixId: string,
  requestedRemixId?: string,
): RecipeFamilyBundle | null {
  const db = getDb()
  const target = db.select().from(recipes).where(eq(recipes.id, recipeOrRemixId)).get()
  if (!target || target.deletedAt) return null

  let rootRow = target
  if (target.parentRecipeId) {
    const parent = db.select().from(recipes).where(eq(recipes.id, target.parentRecipeId)).get()
    if (parent && !parent.deletedAt) {
      rootRow = parent
    }
  }

  const siblingRemixRows = db
    .select()
    .from(recipes)
    .where(eq(recipes.parentRecipeId, rootRow.id))
    .orderBy(asc(recipes.createdAt))
    .all()
    .filter((r) => !r.deletedAt)

  let activeRow = rootRow
  if (requestedRemixId) {
    const match = siblingRemixRows.find((r) => r.id === requestedRemixId)
    if (match) activeRow = match
  } else if (target.id !== rootRow.id) {
    activeRow = target
  }

  const rootRecipe = hydrateRecipe(rootRow, { includeComments: false })
  const activeRecipe =
    activeRow.id === rootRow.id ? rootRecipe : hydrateRecipe(activeRow, { includeComments: false })

  const remixes: RemixTabSummary[] = siblingRemixRows.map((r) => ({
    id: r.id,
    remixLabel: r.remixLabel || `${r.createdBy}'s Remix`,
    remixNote: r.remixNote,
    createdBy: r.createdBy,
    updatedAt: r.updatedAt,
  }))

  const familyIds = [rootRow.id, ...siblingRemixRows.map((r) => r.id)]
  const labelByRecipeId = new Map<string, string | null>([[rootRow.id, null]])
  for (const r of remixes) {
    labelByRecipeId.set(r.id, r.remixLabel)
  }

  const familyCommentRows = db
    .select()
    .from(comments)
    .where(inArray(comments.recipeId, familyIds))
    .orderBy(asc(comments.createdAt))
    .all()

  const familyPhotos = db
    .select()
    .from(photos)
    .where(inArray(photos.recipeId, familyIds))
    .orderBy(asc(photos.createdAt))
    .all()
    .map(mapPhotoRow)

  const photosByComment = new Map<string, Photo[]>()
  for (const p of familyPhotos) {
    if (p.commentId) {
      const arr = photosByComment.get(p.commentId) ?? []
      arr.push(p)
      photosByComment.set(p.commentId, arr)
    }
  }

  const sharedComments: Comment[] = familyCommentRows.map((c) => ({
    id: c.id,
    recipeId: c.recipeId,
    recipeLabel: labelByRecipeId.get(c.recipeId) ?? null,
    authorName: c.authorName,
    body: c.body,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    photos: photosByComment.get(c.id) ?? [],
  }))

  const fallbackHeroPhoto =
    (rootRecipe.heroPhotoId
      ? rootRecipe.photos.find((p) => p.id === rootRecipe.heroPhotoId) ??
        familyPhotos.find((p) => p.id === rootRecipe.heroPhotoId)
      : undefined) ??
    rootRecipe.photos[0] ??
    null

  return {
    rootRecipe,
    activeRecipe,
    remixes,
    sharedComments,
    fallbackHeroPhoto,
  }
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
  if (!photo) return null

  const isDirectMatch = photo.recipeId === recipe.id
  const isPromotedHero = recipe.heroPhotoId === photo.id

  let isParentFallbackHero = false
  if (!isDirectMatch && !isPromotedHero && recipe.parentRecipeId) {
    const parent = db.select().from(recipes).where(eq(recipes.id, recipe.parentRecipeId)).get()
    if (parent && !parent.deletedAt) {
      if (parent.heroPhotoId === photo.id) {
        isParentFallbackHero = true
      } else if (photo.recipeId === parent.id && photo.commentId === null) {
        isParentFallbackHero = true
      }
    }
  }

  if (!isDirectMatch && !isParentFallbackHero && !isPromotedHero) return null
  // Comment photos are private unless explicitly promoted as this recipe's (or fallback parent's) hero photo
  if (photo.commentId !== null && !isPromotedHero && !isParentFallbackHero) return null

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

  // If heroPhotoId points to a promoted family photo (e.g. from a shared comment on a sibling/parent), include it
  if (row.heroPhotoId && !galleryPhotos.some((p) => p.id === row.heroPhotoId)) {
    const externalHero = db.select().from(photos).where(eq(photos.id, row.heroPhotoId)).get()
    if (externalHero) {
      galleryPhotos.unshift(mapPhotoRow(externalHero))
    }
  }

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
    shareToken: row.shareToken,
    parentRecipeId: row.parentRecipeId,
    remixLabel: row.remixLabel,
    remixNote: row.remixNote,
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
    allergens: parseAllergensColumn(row.allergens),
    allergensReviewed: Boolean(row.allergensReviewed),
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
    parentRecipeId: snapshot.parentRecipeId || null,
    remixLabel: snapshot.remixLabel || null,
    remixNote: snapshot.remixNote || null,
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
    allergens: normalizeAllergens(snapshot.allergens ?? []),
    allergensReviewed: Boolean(snapshot.allergensReviewed),
  }
}

function buildSnapshot(recipe: Recipe): RecipeSnapshot {
  return canonicalizeSnapshot({
    parentRecipeId: recipe.parentRecipeId,
    remixLabel: recipe.remixLabel,
    remixNote: recipe.remixNote,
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
    allergens: recipe.allergens,
    allergensReviewed: recipe.allergensReviewed,
  })
}

function buildSnapshotFromInput(
  input: RecipeInput,
  fallbackHeroPhotoId: string | null,
  fallbackParentRecipeId: string | null,
  fallbackAllergensReviewed = false,
): RecipeSnapshot {
  const normalizedAllergens = normalizeAllergens(input.allergens ?? [])
  return canonicalizeSnapshot({
    parentRecipeId:
      input.parentRecipeId !== undefined
        ? input.parentRecipeId || null
        : fallbackParentRecipeId,
    remixLabel: input.remixLabel || null,
    remixNote: input.remixNote || null,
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
    allergens: normalizedAllergens,
    allergensReviewed:
      input.allergensReviewed !== undefined
        ? input.allergensReviewed
        : fallbackAllergensReviewed || normalizedAllergens.length > 0,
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

  // Enforce 1-level hierarchy: remixing a remix always links to the original root recipe
  let resolvedParentId: string | null = input.parentRecipeId || null
  if (resolvedParentId) {
    const parentRow = db.select().from(recipes).where(eq(recipes.id, resolvedParentId)).get()
    if (!parentRow || parentRow.deletedAt) {
      throw new Error('Parent recipe not found')
    }
    resolvedParentId = parentRow.parentRecipeId || parentRow.id
  }

  const normalizedAllergens = normalizeAllergens(input.allergens ?? [])
  const allergensReviewed =
    input.allergensReviewed !== undefined
      ? input.allergensReviewed
      : normalizedAllergens.length > 0

  const tx = sqlite.transaction(() => {
    db.insert(recipes)
      .values({
        id,
        shareToken: generateCryptoShareToken(),
        parentRecipeId: resolvedParentId,
        remixLabel: resolvedParentId ? input.remixLabel?.trim() || `${input.authorName}'s Remix` : null,
        remixNote: resolvedParentId ? input.remixNote?.trim() || null : null,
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
        allergens: JSON.stringify(normalizedAllergens),
        allergensReviewed: allergensReviewed ? 1 : 0,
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

  const resolvedRemixLabel = prior.parentRecipeId
    ? input.remixLabel?.trim() || prior.remixLabel
    : input.remixLabel?.trim() || null
  const resolvedRemixNote = input.remixNote?.trim() || null

  const normalizedAllergens = normalizeAllergens(input.allergens ?? [])
  const nextAllergensReviewed =
    input.allergensReviewed !== undefined
      ? input.allergensReviewed
      : prior.allergensReviewed ||
        JSON.stringify(prior.allergens) !== JSON.stringify(normalizedAllergens)

  const priorSnapshot = buildSnapshot(prior)
  const nextSnapshot = buildSnapshotFromInput(
    {
      ...input,
      remixLabel: resolvedRemixLabel,
      remixNote: resolvedRemixNote,
      allergens: normalizedAllergens,
      allergensReviewed: nextAllergensReviewed,
    },
    prior.heroPhotoId,
    prior.parentRecipeId,
    prior.allergensReviewed,
  )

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
        remixLabel: resolvedRemixLabel,
        remixNote: resolvedRemixNote,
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
        allergens: JSON.stringify(normalizedAllergens),
        allergensReviewed: nextAllergensReviewed ? 1 : 0,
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
    parentRecipeId: snapshot.parentRecipeId ?? undefined,
    remixLabel: snapshot.remixLabel ?? null,
    remixNote: snapshot.remixNote ?? null,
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
    allergens: normalizeAllergens(snapshot.allergens ?? []),
    allergensReviewed: Boolean(snapshot.allergensReviewed),
  })
}

export function softDeleteRecipe(id: string, deletedBy?: string): void {
  const db = getDb()
  const sqlite = getSqlite()
  const ts = nowIso()

  const tx = sqlite.transaction(() => {
    db.update(recipes)
      .set({
        deletedAt: ts,
        updatedAt: ts,
        ...(deletedBy ? { updatedBy: deletedBy } : {}),
      })
      .where(eq(recipes.id, id))
      .run()

    // If a root recipe with active remixes is deleted, promote the oldest remix to root so none are orphaned
    const activeChildren = db
      .select()
      .from(recipes)
      .where(eq(recipes.parentRecipeId, id))
      .orderBy(asc(recipes.createdAt))
      .all()
      .filter((r) => !r.deletedAt)

    if (activeChildren.length > 0) {
      const [promoted, ...rest] = activeChildren
      db.update(recipes)
        .set({ parentRecipeId: null, updatedAt: ts })
        .where(eq(recipes.id, promoted.id))
        .run()
      for (const sibling of rest) {
        db.update(recipes)
          .set({ parentRecipeId: promoted.id, updatedAt: ts })
          .where(eq(recipes.id, sibling.id))
          .run()
      }
      syncRecipeFts(sqlite, promoted.id)
    }

    syncRecipeFts(sqlite, id)
  })

  tx()
}

export function restoreDeletedRecipe(id: string): Recipe {
  const db = getDb()
  const sqlite = getSqlite()
  const ts = nowIso()

  const existing = db.select().from(recipes).where(eq(recipes.id, id)).get()
  if (!existing) throw new Error('Recipe not found')

  // If restoring a remix whose parent is still deleted or gone, promote it to a standalone root recipe
  // so it doesn't become an invisible orphan hidden from the main list.
  let nextParentId = existing.parentRecipeId
  if (nextParentId) {
    const parent = db.select().from(recipes).where(eq(recipes.id, nextParentId)).get()
    if (!parent || parent.deletedAt) {
      nextParentId = null
    }
  }

  db.update(recipes)
    .set({ deletedAt: null, parentRecipeId: nextParentId, updatedAt: ts })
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
  const target = db.select().from(recipes).where(eq(recipes.id, recipeId)).get()
  if (!photo || !target) {
    throw new Error('Photo does not belong to this recipe')
  }
  const photoOwner =
    photo.recipeId === recipeId
      ? target
      : db.select().from(recipes).where(eq(recipes.id, photo.recipeId)).get()
  if (!photoOwner) {
    throw new Error('Photo does not belong to this recipe')
  }
  const targetRoot = target.parentRecipeId || target.id
  const photoRoot = photoOwner.parentRecipeId || photoOwner.id
  if (targetRoot !== photoRoot) {
    throw new Error('Photo does not belong to this recipe')
  }
  db.update(recipes)
    .set({ heroPhotoId: photoId, updatedAt: nowIso() })
    .where(eq(recipes.id, recipeId))
    .run()
}

export function commentBelongsToRecipe(commentId: string, recipeId: string): boolean {
  const db = getDb()
  const row = db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.recipeId, recipeId)))
    .get()
  return Boolean(row)
}

export function createComment(input: {
  recipeId: string
  authorName: string
  body: string
  photoIds?: string[]
}): Comment {
  const db = getDb()
  const sqlite = getSqlite()
  const recipe = db.select().from(recipes).where(eq(recipes.id, input.recipeId)).get()
  if (!recipe || recipe.deletedAt) throw new Error('Recipe not found')

  const id = nanoid(12)
  const ts = nowIso()
  const trimmedAuthor = input.authorName.trim()
  const trimmedBody = input.body.trim()

  const tx = sqlite.transaction(() => {
    db.insert(comments)
      .values({
        id,
        recipeId: input.recipeId,
        authorName: trimmedAuthor,
        body: trimmedBody,
        createdAt: ts,
        updatedAt: ts,
      })
      .run()

    if (input.photoIds && input.photoIds.length > 0) {
      for (const pid of input.photoIds.slice(0, 4)) {
        db.update(photos)
          .set({ commentId: id })
          .where(
            and(
              eq(photos.id, pid),
              eq(photos.recipeId, input.recipeId),
              isNull(photos.commentId),
            ),
          )
          .run()
      }
    }
  })
  tx()

  const attachedPhotos = db
    .select()
    .from(photos)
    .where(eq(photos.commentId, id))
    .all()
    .map(mapPhotoRow)

  return {
    id,
    recipeId: input.recipeId,
    authorName: trimmedAuthor,
    body: trimmedBody,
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

export interface AiLibrarySnapshot {
  totalRecipes: number
  foodCount: number
  drinkCount: number
  remixCount: number
  tags: string[]
}

export function getLibrarySnapshotForAi(): AiLibrarySnapshot {
  ensureSampleRecipesSeeded()
  const sqlite = getSqlite()
  const counts = sqlite
    .prepare(
      `SELECT
         SUM(CASE WHEN parent_recipe_id IS NULL THEN 1 ELSE 0 END) AS total_root,
         SUM(CASE WHEN parent_recipe_id IS NULL AND recipe_type != 'drink' THEN 1 ELSE 0 END) AS food_count,
         SUM(CASE WHEN parent_recipe_id IS NULL AND recipe_type = 'drink' THEN 1 ELSE 0 END) AS drink_count,
         SUM(CASE WHEN parent_recipe_id IS NOT NULL THEN 1 ELSE 0 END) AS remix_count
       FROM recipes
       WHERE deleted_at IS NULL`,
    )
    .get() as {
    total_root: number | null
    food_count: number | null
    drink_count: number | null
    remix_count: number | null
  }

  return {
    totalRecipes: counts.total_root ?? 0,
    foodCount: counts.food_count ?? 0,
    drinkCount: counts.drink_count ?? 0,
    remixCount: counts.remix_count ?? 0,
    tags: listAllTags().map((t) => t.name),
  }
}

export function getHomeContextForAi(): LiveHomeContext {
  const settings = getAppSettings()
  const snapshot = getLibrarySnapshotForAi()
  return {
    kind: 'home',
    altitudeFt: settings.defaultAltitudeFt,
    totalRecipes: snapshot.totalRecipes,
  }
}

function normalizeFeedbackCategory(raw: string | null | undefined): FeedbackCategory {
  if (
    raw === 'recipe-request' ||
    raw === 'feature' ||
    raw === 'bug' ||
    raw === 'ux' ||
    raw === 'other'
  ) {
    return raw
  }
  return 'other'
}

function normalizeFeedbackStatus(raw: string | null | undefined): FeedbackStatus {
  return raw === 'resolved' ? 'resolved' : 'open'
}

function mapFeedbackRow(row: typeof appFeedback.$inferSelect): AppFeedback {
  return {
    id: row.id,
    category: normalizeFeedbackCategory(row.category),
    summary: row.summary,
    details: row.details,
    submittedBy: row.submittedBy,
    pageContext: row.pageContext,
    status: normalizeFeedbackStatus(row.status),
    createdAt: row.createdAt,
  }
}

export function createFeedback(input: {
  category: FeedbackCategory
  summary: string
  details: string
  submittedBy: string
  pageContext?: string | null
}): AppFeedback {
  const db = getDb()
  const id = `fb-${nanoid(10)}`
  const createdAt = nowIso()
  const row = {
    id,
    category: normalizeFeedbackCategory(input.category),
    summary: input.summary.trim().slice(0, 200),
    details: input.details.trim().slice(0, 4000),
    submittedBy: input.submittedBy.trim().slice(0, 80) || 'Family Member',
    pageContext: input.pageContext?.trim().slice(0, 200) || null,
    status: 'open' as const,
    createdAt,
  }
  db.insert(appFeedback).values(row).run()
  return mapFeedbackRow(row)
}

export function listFeedback(): AppFeedback[] {
  const db = getDb()
  const rows = db
    .select()
    .from(appFeedback)
    .orderBy(desc(appFeedback.createdAt))
    .all()
  // Sort open items first, then resolved, preserving newest-first within each group
  return rows
    .map(mapFeedbackRow)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1
      return b.createdAt.localeCompare(a.createdAt)
    })
}

export function updateFeedbackStatus(id: string, status: FeedbackStatus): AppFeedback | null {
  const db = getDb()
  const normalized = normalizeFeedbackStatus(status)
  db.update(appFeedback)
    .set({ status: normalized })
    .where(eq(appFeedback.id, id))
    .run()
  const updated = db.select().from(appFeedback).where(eq(appFeedback.id, id)).get()
  return updated ? mapFeedbackRow(updated) : null
}

export function deleteFeedback(id: string): void {
  const db = getDb()
  db.delete(appFeedback).where(eq(appFeedback.id, id)).run()
}
