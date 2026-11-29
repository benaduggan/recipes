export interface IngredientRowItem {
  kind: 'ingredient'
  localId: string
  quantity: string
  quantityMax: string
  unit: string
  weightGrams: string
  weightIsEstimated: boolean
  name: string
  note: string
  badge: string
  altitudeNote: string
}

export interface SectionRowItem {
  kind: 'section'
  localId: string
  title: string
}

export type IngredientListItem = IngredientRowItem | SectionRowItem

export interface StepRowItem {
  kind: 'step'
  localId: string
  body: string
}

export type StepListItem = StepRowItem | SectionRowItem

let idCounter = 0

export function makeEditorLocalId(prefix = 'row'): string {
  idCounter += 1
  return `${prefix}-${Date.now()}-${idCounter}-${Math.random().toString(36).slice(2, 6)}`
}

export function createEmptyIngredientItem(): IngredientRowItem {
  return {
    kind: 'ingredient',
    localId: makeEditorLocalId('ing'),
    quantity: '',
    quantityMax: '',
    unit: '',
    weightGrams: '',
    weightIsEstimated: false,
    name: '',
    note: '',
    badge: '',
    altitudeNote: '',
  }
}

export function createEmptySectionItem(title = ''): SectionRowItem {
  return {
    kind: 'section',
    localId: makeEditorLocalId('sec'),
    title,
  }
}

export function createEmptyStepItem(): StepRowItem {
  return {
    kind: 'step',
    localId: makeEditorLocalId('step'),
    body: '',
  }
}

export interface RawSeedIngredient {
  sectionHeader?: string | null
  quantity?: number | null
  quantityMax?: number | null
  unit?: string | null
  weightGrams?: number | null
  weightIsEstimated?: boolean
  name: string
  note?: string | null
  badge?: string | null
  altitudeNote?: string | null
}

/**
 * Converts persisted flat ingredient rows (with repeated `sectionHeader`) into
 * interleaved visual section headers + ingredient items for the sortable editor.
 */
export function hydrateIngredientItems(rows: RawSeedIngredient[]): IngredientListItem[] {
  if (rows.length === 0) return [createEmptyIngredientItem()]

  const items: IngredientListItem[] = []
  let activeSection: string | null = null

  for (const row of rows) {
    const nextSection = row.sectionHeader?.trim() || null
    if (nextSection && nextSection !== activeSection) {
      items.push(createEmptySectionItem(nextSection))
      activeSection = nextSection
    } else if (!nextSection) {
      activeSection = null
    }

    items.push({
      kind: 'ingredient',
      localId: makeEditorLocalId('ing'),
      quantity: row.quantity != null ? String(row.quantity) : '',
      quantityMax: row.quantityMax != null ? String(row.quantityMax) : '',
      unit: row.unit ?? '',
      weightGrams: row.weightGrams != null ? String(row.weightGrams) : '',
      weightIsEstimated: Boolean(row.weightIsEstimated),
      name: row.name ?? '',
      note: row.note ?? '',
      badge: row.badge ?? '',
      altitudeNote: row.altitudeNote ?? '',
    })
  }

  return items
}

const UNICODE_FRAC_MAP: Record<string, string> = {
  '⅛': '1/8',
  '¼': '1/4',
  '⅓': '1/3',
  '⅜': '3/8',
  '½': '1/2',
  '⅝': '5/8',
  '⅔': '2/3',
  '¾': '3/4',
  '⅞': '7/8',
}

/**
 * Parses a user-entered quantity string supporting decimals ("0.75"),
 * fractions ("3/4"), mixed numbers ("1 1/2"), and unicode fractions ("¾", "1½").
 */
export function parseQuantityInput(raw: string): number | null {
  let text = raw.trim()
  if (!text) return null
  for (const [sym, ascii] of Object.entries(UNICODE_FRAC_MAP)) {
    text = text.replace(new RegExp(`(\\d)${sym}`, 'g'), `$1 ${ascii}`)
    text = text.replace(new RegExp(sym, 'g'), ascii)
  }
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (mixed) {
    const den = Number(mixed[3])
    if (den > 0) return Number(mixed[1]) + Number(mixed[2]) / den
  }
  const frac = text.match(/^(\d+)\/(\d+)$/)
  if (frac) {
    const den = Number(frac[2])
    if (den > 0) return Number(frac[1]) / den
  }
  const num = Number(text)
  return Number.isFinite(num) && num > 0 ? num : null
}

/**
 * Serializes interleaved section headers + ingredient items back to flat DB rows,
 * attaching the nearest preceding section header to each ingredient.
 */
export function serializeIngredientItems(items: IngredientListItem[]) {
  const out: Array<{
    sortOrder: number
    sectionHeader: string | null
    quantity: number | null
    quantityMax: number | null
    unit: string | null
    weightGrams: number | null
    weightIsEstimated: boolean
    name: string
    note: string | null
    badge: string | null
    altitudeNote: string | null
  }> = []

  let currentSection: string | null = null

  for (const item of items) {
    if (item.kind === 'section') {
      currentSection = item.title.trim() || null
      continue
    }
    if (!item.name.trim()) continue

    const qty = parseQuantityInput(item.quantity)
    const qtyMax = parseQuantityInput(item.quantityMax)
    const wt = item.weightGrams.trim() ? Number(item.weightGrams) : null

    out.push({
      sortOrder: out.length,
      sectionHeader: currentSection,
      quantity: qty,
      quantityMax: qtyMax,
      unit: item.unit.trim() || null,
      weightGrams: wt != null && Number.isFinite(wt) && wt > 0 ? wt : null,
      weightIsEstimated: item.weightIsEstimated,
      name: item.name.trim(),
      note: item.note.trim() || null,
      badge: item.badge.trim() || null,
      altitudeNote: item.altitudeNote.trim() || null,
    })
  }

  return out
}

export interface RawSeedStep {
  sectionHeader?: string | null
  body: string
}

export function hydrateStepItems(rows: RawSeedStep[]): StepListItem[] {
  if (rows.length === 0) return [createEmptyStepItem()]

  const items: StepListItem[] = []
  let activeSection: string | null = null

  for (const row of rows) {
    const nextSection = row.sectionHeader?.trim() || null
    if (nextSection && nextSection !== activeSection) {
      items.push(createEmptySectionItem(nextSection))
      activeSection = nextSection
    } else if (!nextSection) {
      activeSection = null
    }

    items.push({
      kind: 'step',
      localId: makeEditorLocalId('step'),
      body: row.body ?? '',
    })
  }

  return items
}

export function serializeStepItems(items: StepListItem[]) {
  const out: Array<{
    sortOrder: number
    sectionHeader: string | null
    body: string
  }> = []

  let currentSection: string | null = null

  for (const item of items) {
    if (item.kind === 'section') {
      currentSection = item.title.trim() || null
      continue
    }
    if (!item.body.trim()) continue

    out.push({
      sortOrder: out.length,
      sectionHeader: currentSection,
      body: item.body.trim(),
    })
  }

  return out
}
