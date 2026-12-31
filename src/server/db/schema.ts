import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  index,
} from 'drizzle-orm/sqlite-core'

export const recipes = sqliteTable(
  'recipes',
  {
    id: text('id').primaryKey(),
    shareToken: text('share_token').unique(),
    parentRecipeId: text('parent_recipe_id'),
    remixLabel: text('remix_label'),
    remixNote: text('remix_note'),
    recipeType: text('recipe_type').notNull().default('food'),
    title: text('title').notNull(),
    description: text('description'),
    notes: text('notes'),
    servings: real('servings').notNull().default(4),
    servingsUnit: text('servings_unit').notNull().default('servings'),
    prepTimeMin: integer('prep_time_min'),
    cookTimeMin: integer('cook_time_min'),
    ovenTempF: integer('oven_temp_f'),
    panSize: text('pan_size'),
    scalingNotes: text('scaling_notes'),
    altitudeEnabled: integer('altitude_enabled').notNull().default(0),
    altitudeTempF: integer('altitude_temp_f'),
    altitudeCookTimeNote: text('altitude_cook_time_note'),
    altitudeNotes: text('altitude_notes'),
    heroPhotoId: text('hero_photo_id'),
    sourceUrl: text('source_url'),
    allergens: text('allergens').notNull().default('[]'),
    allergensReviewed: integer('allergens_reviewed').notNull().default(0),
    createdBy: text('created_by').notNull(),
    updatedBy: text('updated_by').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    index('idx_recipes_deleted_at').on(t.deletedAt),
    index('idx_recipes_share_token').on(t.shareToken),
    index('idx_recipes_recipe_type').on(t.recipeType),
    index('idx_recipes_parent_recipe_id').on(t.parentRecipeId),
  ],
)

export const ingredients = sqliteTable(
  'ingredients',
  {
    id: text('id').primaryKey(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull(),
    sectionHeader: text('section_header'),
    quantity: real('quantity'),
    quantityMax: real('quantity_max'),
    unit: text('unit'),
    weightGrams: real('weight_grams'),
    weightIsEstimated: integer('weight_is_estimated').notNull().default(0),
    name: text('name').notNull(),
    note: text('note'),
    badge: text('badge'),
    altitudeNote: text('altitude_note'),
  },
  (t) => [index('idx_ingredients_recipe_id').on(t.recipeId)],
)

export const steps = sqliteTable(
  'steps',
  {
    id: text('id').primaryKey(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull(),
    sectionHeader: text('section_header'),
    body: text('body').notNull(),
  },
  (t) => [index('idx_steps_recipe_id').on(t.recipeId)],
)

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
})

export const recipeTags = sqliteTable(
  'recipe_tags',
  {
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.tagId] })],
)

export const comments = sqliteTable(
  'comments',
  {
    id: text('id').primaryKey(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index('idx_comments_recipe_id').on(t.recipeId)],
)

export const photos = sqliteTable(
  'photos',
  {
    id: text('id').primaryKey(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    commentId: text('comment_id').references(() => comments.id, {
      onDelete: 'cascade',
    }),
    filePath: text('file_path').notNull(),
    thumbPath: text('thumb_path').notNull(),
    caption: text('caption'),
    uploadedBy: text('uploaded_by').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index('idx_photos_recipe_id').on(t.recipeId),
    index('idx_photos_comment_id').on(t.commentId),
  ],
)

export const recipeRevisions = sqliteTable(
  'recipe_revisions',
  {
    id: text('id').primaryKey(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    snapshotJson: text('snapshot_json').notNull(),
    editedBy: text('edited_by').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index('idx_revisions_recipe_id').on(t.recipeId)],
)

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const appFeedback = sqliteTable(
  'app_feedback',
  {
    id: text('id').primaryKey(),
    category: text('category').notNull().default('feature'),
    summary: text('summary').notNull(),
    details: text('details').notNull(),
    submittedBy: text('submitted_by').notNull(),
    pageContext: text('page_context'),
    status: text('status').notNull().default('open'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index('idx_app_feedback_status').on(t.status),
    index('idx_app_feedback_created_at').on(t.createdAt),
  ],
)

export const userProfiles = sqliteTable('user_profiles', {
  userKey: text('user_key').primaryKey(),
  displayName: text('display_name'),
  avoidAllergens: text('avoid_allergens').notNull().default('[]'),
  dietaryNotes: text('dietary_notes'),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
})

export const userFavorites = sqliteTable(
  'user_favorites',
  {
    userKey: text('user_key').notNull().references(() => userProfiles.userKey, { onDelete: 'cascade' }),
    recipeId: text('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.userKey, t.recipeId] }),
    index('idx_user_favorites_recipe_id').on(t.recipeId),
  ],
)
