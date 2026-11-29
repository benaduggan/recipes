import type Database from 'better-sqlite3'

/**
 * Builds a safe FTS5 MATCH query from user input.
 * Supports multi-word prefix search (e.g., "sour cr" -> `"sour"* "cr"*`).
 */
export function buildFtsQuery(rawQuery: string): string | null {
  const cleaned = rawQuery
    .replace(/["'*^():\-+]/g, ' ')
    .trim()
  if (!cleaned) return null

  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 12)

  if (tokens.length === 0) return null
  return tokens.map((token) => `"${token}"*`).join(' ')
}

export function syncRecipeFts(sqlite: Database.Database, recipeId: string): void {
  sqlite.prepare('DELETE FROM recipes_fts WHERE recipe_id = ?').run(recipeId)

  const recipe = sqlite
    .prepare(
      `SELECT id, title, description, notes, remix_label, remix_note, pan_size, altitude_notes, deleted_at
       FROM recipes WHERE id = ?`,
    )
    .get(recipeId) as
    | {
        id: string
        title: string
        description: string | null
        notes: string | null
        remix_label: string | null
        remix_note: string | null
        pan_size: string | null
        altitude_notes: string | null
        deleted_at: string | null
      }
    | undefined

  if (!recipe || recipe.deleted_at) return

  const ingRows = sqlite
    .prepare(
      `SELECT name, note, badge, section_header, altitude_note
       FROM ingredients WHERE recipe_id = ? ORDER BY sort_order ASC`,
    )
    .all(recipeId) as Array<{
    name: string
    note: string | null
    badge: string | null
    section_header: string | null
    altitude_note: string | null
  }>

  const stepRows = sqlite
    .prepare(
      `SELECT section_header, body FROM steps WHERE recipe_id = ? ORDER BY sort_order ASC`,
    )
    .all(recipeId) as Array<{ section_header: string | null; body: string }>

  const tagRows = sqlite
    .prepare(
      `SELECT t.name FROM tags t
       INNER JOIN recipe_tags rt ON rt.tag_id = t.id
       WHERE rt.recipe_id = ?`,
    )
    .all(recipeId) as Array<{ name: string }>

  const ingredientsText = ingRows
    .map((r) => [r.section_header, r.name, r.note, r.badge, r.altitude_note].filter(Boolean).join(' '))
    .join('\n')

  const stepsText = stepRows
    .map((r) => [r.section_header, r.body].filter(Boolean).join(' '))
    .join('\n')

  const tagsText = tagRows.map((t) => t.name).join(' ')
  const descText = [
    recipe.description,
    recipe.remix_label,
    recipe.remix_note,
    recipe.notes,
    recipe.pan_size,
    recipe.altitude_notes,
  ]
    .filter(Boolean)
    .join('\n')

  sqlite
    .prepare(
      `INSERT INTO recipes_fts (recipe_id, title, description, ingredients_text, steps_text, tags_text)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(recipe.id, recipe.title, descText, ingredientsText, stepsText, tagsText)
}

export function rebuildAllFts(sqlite: Database.Database): void {
  sqlite.exec('DELETE FROM recipes_fts')
  const ids = sqlite
    .prepare('SELECT id FROM recipes WHERE deleted_at IS NULL')
    .all() as Array<{ id: string }>
  for (const row of ids) {
    syncRecipeFts(sqlite, row.id)
  }
}

export function searchRecipeIdsFts(
  sqlite: Database.Database,
  rawQuery: string,
): string[] {
  const ftsQuery = buildFtsQuery(rawQuery)
  if (!ftsQuery) return []

  const rows = sqlite
    .prepare(
      `SELECT recipe_id, bm25(recipes_fts, 10.0, 3.0, 6.0, 2.0, 5.0) AS rank
       FROM recipes_fts
       WHERE recipes_fts MATCH ?
       ORDER BY rank ASC
       LIMIT 200`,
    )
    .all(ftsQuery) as Array<{ recipe_id: string }>

  return rows.map((r) => r.recipe_id)
}
