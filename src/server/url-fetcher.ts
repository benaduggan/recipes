import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import net from 'node:net'

export interface ExtractedUrlRecipeContent {
  url: string
  title: string | null
  strategy: 'json-ld' | 'readability'
  content: string
}

/**
 * Checks whether a hostname or IP points to localhost / private RFC1918 / link-local addresses.
 */
export function isBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true
  }

  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number)
    const [a, b] = parts
    if (a === 10) return true
    if (a === 127) return true
    if (a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT / Tailscale
  }

  if (net.isIPv6(lower)) {
    if (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true
    }
  }

  return false
}

function findJsonLdRecipe(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJsonLdRecipe(item)
      if (found) return found
    }
    return null
  }

  const record = node as Record<string, unknown>
  const typeVal = record['@type']
  if (
    typeVal === 'Recipe' ||
    (Array.isArray(typeVal) && typeVal.includes('Recipe'))
  ) {
    return record
  }

  if (record['@graph']) {
    const found = findJsonLdRecipe(record['@graph'])
    if (found) return found
  }

  return null
}

function formatJsonLdRecipe(recipe: Record<string, unknown>): string {
  const lines: string[] = []
  if (typeof recipe.name === 'string') lines.push(`Title: ${recipe.name}`)
  if (typeof recipe.description === 'string') lines.push(`Description: ${recipe.description}`)
  if (recipe.recipeYield) lines.push(`Yield: ${JSON.stringify(recipe.recipeYield)}`)
  if (recipe.prepTime) lines.push(`Prep Time: ${String(recipe.prepTime)}`)
  if (recipe.cookTime) lines.push(`Cook Time: ${String(recipe.cookTime)}`)
  if (recipe.totalTime) lines.push(`Total Time: ${String(recipe.totalTime)}`)
  if (recipe.recipeCategory) lines.push(`Category: ${JSON.stringify(recipe.recipeCategory)}`)
  if (recipe.keywords) lines.push(`Keywords: ${JSON.stringify(recipe.keywords)}`)

  if (Array.isArray(recipe.recipeIngredient)) {
    lines.push('\nIngredients:')
    for (const item of recipe.recipeIngredient) {
      if (typeof item === 'string') lines.push(`- ${item}`)
    }
  }

  if (recipe.recipeInstructions) {
    lines.push('\nInstructions:')
    const flattenInstructions = (inst: unknown): void => {
      if (typeof inst === 'string') {
        lines.push(inst)
      } else if (Array.isArray(inst)) {
        inst.forEach(flattenInstructions)
      } else if (inst && typeof inst === 'object') {
        const obj = inst as Record<string, unknown>
        if (obj['@type'] === 'HowToSection' && typeof obj.name === 'string') {
          lines.push(`\n[${obj.name}]`)
          flattenInstructions(obj.itemListElement)
        } else if (typeof obj.text === 'string') {
          lines.push(`- ${obj.text}`)
        } else if (typeof obj.name === 'string') {
          lines.push(`- ${obj.name}`)
        }
      }
    }
    flattenInstructions(recipe.recipeInstructions)
  }

  return lines.join('\n')
}

/**
 * Extracts recipe text from raw HTML:
 * 1. Tries JSON-LD schema.org/Recipe first.
 * 2. Falls back to @mozilla/readability via linkedom.
 */
export function extractRecipeFromHtml(
  html: string,
  url: string,
): ExtractedUrlRecipeContent {
  const { document } = parseHTML(html)

  // 1. Try JSON-LD Recipe blocks
  const scripts = Array.from(
    document.querySelectorAll('script[type="application/ld+json"]'),
  )
  for (const script of scripts) {
    const raw = script.textContent?.trim()
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw)
      const recipeObj = findJsonLdRecipe(parsed)
      if (recipeObj) {
        return {
          url,
          title: typeof recipeObj.name === 'string' ? recipeObj.name : document.title || null,
          strategy: 'json-ld',
          content: formatJsonLdRecipe(recipeObj),
        }
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }

  // 2. Fallback to @mozilla/readability
  try {
    const reader = new Readability(document as unknown as Document)
    const article = reader.parse()
    if (article?.textContent?.trim()) {
      return {
        url,
        title: article.title || document.title || null,
        strategy: 'readability',
        content: article.textContent.trim().slice(0, 24_000),
      }
    }
  } catch {
    // fallback to body text
  }

  const fallbackText = (document.body?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24_000)

  return {
    url,
    title: document.title || null,
    strategy: 'readability',
    content: fallbackText,
  }
}

export async function fetchRecipeUrlContent(rawUrl: string): Promise<ExtractedUrlRecipeContent> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error('Please enter a valid http:// or https:// URL')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported')
  }

  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Private or local network URLs are not allowed')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)

  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; FamilyTableRecipeBot/1.0; +https://github.com/benaduggan/recipes)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    })

    if (!res.ok) {
      throw new Error(`Could not fetch URL (HTTP ${res.status})`)
    }

    const html = await res.text()
    const extracted = extractRecipeFromHtml(html, res.url || parsed.toString())
    if (!extracted.content || extracted.content.length < 30) {
      throw new Error('Could not find recipe content on that page. Try pasting the recipe text instead.')
    }
    return extracted
  } finally {
    clearTimeout(timeout)
  }
}
