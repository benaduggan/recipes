import crypto from 'node:crypto'
import fs from 'node:fs'
import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'
import { getBackupsDir, getDataDir, getDbPath, getDefaultAltitudeFt, getUploadsDir } from '../env'
import { startBackupScheduler } from '../backup'

export type AppDb = BetterSQLite3Database<typeof schema>

interface DbSingleton {
  sqlite: Database.Database
  db: AppDb
  dbPath: string
}

const globalForDb = globalThis as unknown as {
  __recipesDb?: DbSingleton
}

function initializeSchema(sqlite: Database.Database): void {
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('synchronous = NORMAL')

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      share_token TEXT UNIQUE,
      parent_recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
      remix_label TEXT,
      remix_note TEXT,
      recipe_type TEXT NOT NULL DEFAULT 'food',
      title TEXT NOT NULL,
      description TEXT,
      notes TEXT,
      servings REAL NOT NULL DEFAULT 4,
      servings_unit TEXT NOT NULL DEFAULT 'servings',
      prep_time_min INTEGER,
      cook_time_min INTEGER,
      oven_temp_f INTEGER,
      pan_size TEXT,
      scaling_notes TEXT,
      altitude_enabled INTEGER NOT NULL DEFAULT 0,
      altitude_temp_f INTEGER,
      altitude_cook_time_note TEXT,
      altitude_notes TEXT,
      hero_photo_id TEXT,
      source_url TEXT,
      allergens TEXT NOT NULL DEFAULT '[]',
      allergens_reviewed INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    );

    CREATE INDEX IF NOT EXISTS idx_recipes_deleted_at ON recipes(deleted_at);
    CREATE INDEX IF NOT EXISTS idx_recipes_share_token ON recipes(share_token);

    CREATE TABLE IF NOT EXISTS ingredients (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL,
      section_header TEXT,
      quantity REAL,
      quantity_max REAL,
      unit TEXT,
      weight_grams REAL,
      weight_is_estimated INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      note TEXT,
      badge TEXT,
      altitude_note TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_ingredients_recipe_id ON ingredients(recipe_id);

    CREATE TABLE IF NOT EXISTS steps (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL,
      section_header TEXT,
      body TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_steps_recipe_id ON steps(recipe_id);

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS recipe_tags (
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (recipe_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_comments_recipe_id ON comments(recipe_id);

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      thumb_path TEXT NOT NULL,
      caption TEXT,
      uploaded_by TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_photos_recipe_id ON photos(recipe_id);
    CREATE INDEX IF NOT EXISTS idx_photos_comment_id ON photos(comment_id);

    CREATE TABLE IF NOT EXISTS recipe_revisions (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      snapshot_json TEXT NOT NULL,
      edited_by TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_revisions_recipe_id ON recipe_revisions(recipe_id);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_feedback (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL DEFAULT 'feature',
      summary TEXT NOT NULL,
      details TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      page_context TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_app_feedback_status ON app_feedback(status);
    CREATE INDEX IF NOT EXISTS idx_app_feedback_created_at ON app_feedback(created_at);

    CREATE TABLE IF NOT EXISTS user_profiles (
      user_key TEXT PRIMARY KEY,
      display_name TEXT,
      avoid_allergens TEXT NOT NULL DEFAULT '[]',
      dietary_notes TEXT,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_favorites (
      user_key TEXT NOT NULL REFERENCES user_profiles(user_key) ON DELETE CASCADE,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      PRIMARY KEY (user_key, recipe_id)
    );

    CREATE INDEX IF NOT EXISTS idx_user_favorites_recipe_id ON user_favorites(recipe_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS recipes_fts USING fts5(
      recipe_id UNINDEXED,
      title,
      description,
      ingredients_text,
      steps_text,
      tags_text,
      tokenize = 'porter unicode61'
    );
  `)

  // Idempotent additive migrations for existing SQLite databases
  const recipeColumns = new Set(
    (
      sqlite.prepare('PRAGMA table_info(recipes)').all() as Array<{ name: string }>
    ).map((col) => col.name),
  )
  if (!recipeColumns.has('recipe_type')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN recipe_type TEXT NOT NULL DEFAULT 'food'`)
  }
  if (!recipeColumns.has('notes')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN notes TEXT`)
  }
  if (!recipeColumns.has('parent_recipe_id')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN parent_recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL`)
  }
  if (!recipeColumns.has('remix_label')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN remix_label TEXT`)
  }
  if (!recipeColumns.has('remix_note')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN remix_note TEXT`)
  }
  if (!recipeColumns.has('allergens')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN allergens TEXT NOT NULL DEFAULT '[]'`)
  }
  if (!recipeColumns.has('allergens_reviewed')) {
    sqlite.exec(`ALTER TABLE recipes ADD COLUMN allergens_reviewed INTEGER NOT NULL DEFAULT 0`)
  }
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_recipes_recipe_type ON recipes(recipe_type)`)
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_recipes_parent_recipe_id ON recipes(parent_recipe_id)`)

  // Backfill ready-to-go public share tokens for any existing recipes missing one
  const recipesWithoutShareToken = sqlite
    .prepare(`SELECT id FROM recipes WHERE share_token IS NULL`)
    .all() as Array<{ id: string }>
  if (recipesWithoutShareToken.length > 0) {
    const updateShareToken = sqlite.prepare(
      `UPDATE recipes SET share_token = ? WHERE id = ? AND share_token IS NULL`,
    )
    const backfill = sqlite.transaction((rows: Array<{ id: string }>) => {
      for (const row of rows) {
        updateShareToken.run(crypto.randomBytes(18).toString('base64url'), row.id)
      }
    })
    backfill(recipesWithoutShareToken)
  }

  // Ensure default altitude settings exist (high-altitude mode OFF by default)
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('default_altitude_ft', ?)`,
    )
    .run(String(getDefaultAltitudeFt()))
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO app_settings (key, value) VALUES ('altitude_default_on', '0')`,
    )
    .run()
}

export function getDbConnection(): DbSingleton {
  const dbPath = getDbPath()
  if (globalForDb.__recipesDb && globalForDb.__recipesDb.dbPath === dbPath) {
    return globalForDb.__recipesDb
  }

  // Close previous connection if DATA_DIR changed (e.g. in tests)
  if (globalForDb.__recipesDb) {
    try {
      globalForDb.__recipesDb.sqlite.close()
    } catch {
      // ignore
    }
  }

  fs.mkdirSync(getDataDir(), { recursive: true })
  fs.mkdirSync(getUploadsDir(), { recursive: true })
  fs.mkdirSync(getBackupsDir(), { recursive: true })

  const sqlite = new Database(dbPath)
  initializeSchema(sqlite)
  const db = drizzle(sqlite, { schema })

  globalForDb.__recipesDb = { sqlite, db, dbPath }

  // Start weekly (Sunday 3:00 AM) backup scheduler outside of unit test runs
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    startBackupScheduler()
  }

  return globalForDb.__recipesDb
}

export function getDb(): AppDb {
  return getDbConnection().db
}

export function getSqlite(): Database.Database {
  return getDbConnection().sqlite
}

export function closeDbForTests(): void {
  if (globalForDb.__recipesDb) {
    try {
      globalForDb.__recipesDb.sqlite.close()
    } catch {
      // ignore
    }
    globalForDb.__recipesDb = undefined
  }
}
