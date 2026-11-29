import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import net from 'node:net'
import sharp from 'sharp'

export interface ExtractedUrlRecipeContent {
  url: string
  title: string | null
  strategy: 'json-ld' | 'readability'
  content: string
  imageUrls: string[]
}

export interface ImportedRemoteImage {
  name: string
  dataUrl: string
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

const IGNORED_IMAGE_URL_PATTERN =
  /(?:logo|avatar|gravatar|icon|favicon|sprite|emoji|badge|spinner|placeholder|pixel|1x1|blank|spacer|pinterest|facebook|twitter|share-button)/i

function normalizeSafeHttpUrl(raw: string, baseUrl: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null
  try {
    const resolved = new URL(trimmed, baseUrl)
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null
    if (isBlockedHost(resolved.hostname)) return null
    const pathname = resolved.pathname.toLowerCase()
    if (pathname.endsWith('.svg') || pathname.endsWith('.ico') || pathname.endsWith('.gif')) {
      return null
    }
    return resolved.toString()
  } catch {
    return null
  }
}

/**
 * Computes a deduplication key that groups resized/cropped variants of the same photo
 * (e.g. "cookies-500x500.jpg" and "cookies-1200x900.jpg" or "cookies-16x9.jpg").
 */
function imageDedupeKey(imageUrl: string): string {
  try {
    const u = new URL(imageUrl)
    const strippedPath = u.pathname
      .toLowerCase()
      .replace(/-(?:\d+x\d+|1x1|4x3|16x9|3x2|2x3|square|scaled|thumb|thumbnail|medium|large)(?=\.[a-z0-9]+$)/i, '')
    return `${u.hostname}${strippedPath}`
  } catch {
    return imageUrl.toLowerCase()
  }
}

function collectJsonLdImageUrls(imageField: unknown): string[] {
  const candidates: Array<{ url: string; width: number }> = []

  const visit = (node: unknown) => {
    if (!node) return
    if (typeof node === 'string') {
      candidates.push({ url: node, width: 0 })
      return
    }
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      const urlVal =
        typeof obj.url === 'string'
          ? obj.url
          : typeof obj.contentUrl === 'string'
            ? obj.contentUrl
            : null
      if (urlVal) {
        const width = typeof obj.width === 'number' ? obj.width : Number(obj.width) || 0
        candidates.push({ url: urlVal, width })
      }
    }
  }

  visit(imageField)
  // Prefer higher-resolution entries first when JSON-LD lists multiple crops
  candidates.sort((a, b) => b.width - a.width)
  return candidates.map((c) => c.url)
}

function extractCandidateImageUrls(
  document: ReturnType<typeof parseHTML>['document'],
  pageUrl: string,
  jsonLdRecipe: Record<string, unknown> | null,
  maxImages = 4,
): string[] {
  const results: string[] = []
  const seenKeys = new Set<string>()

  const pushCandidate = (rawUrl: string | null | undefined) => {
    if (!rawUrl || results.length >= maxImages) return
    const safeUrl = normalizeSafeHttpUrl(rawUrl, pageUrl)
    if (!safeUrl || IGNORED_IMAGE_URL_PATTERN.test(safeUrl)) return
    const key = imageDedupeKey(safeUrl)
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    results.push(safeUrl)
  }

  // 1. JSON-LD Recipe image(s) (highest signal)
  if (jsonLdRecipe?.image) {
    for (const url of collectJsonLdImageUrls(jsonLdRecipe.image)) {
      pushCandidate(url)
    }
  }

  // 2. OpenGraph / Twitter Card hero images
  const metaSelectors = [
    'meta[property="og:image"]',
    'meta[property="og:image:secure_url"]',
    'meta[name="og:image"]',
    'meta[name="twitter:image"]',
    'meta[property="twitter:image"]',
  ]
  for (const selector of metaSelectors) {
    const nodes = Array.from(document.querySelectorAll(selector))
    for (const node of nodes) {
      pushCandidate(node.getAttribute('content'))
    }
  }

  // 3. Fallback to meaningful article/page <img> tags if we don't have any image yet
  if (results.length === 0) {
    const imgNodes = Array.from(document.querySelectorAll('article img, main img, img'))
    for (const img of imgNodes) {
      if (results.length >= maxImages) break
      const w = Number(img.getAttribute('width')) || 0
      const h = Number(img.getAttribute('height')) || 0
      if ((w > 0 && w < 200) || (h > 0 && h < 150)) continue
      const src =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-lazy-src')
      pushCandidate(src)
    }
  }

  return results
}

/**
 * Extracts recipe text and candidate image URLs from raw HTML:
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
          imageUrls: extractCandidateImageUrls(document, url, recipeObj),
        }
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }

  const imageUrls = extractCandidateImageUrls(document, url, null)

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
        imageUrls,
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
    imageUrls,
  }
}

const MAX_REMOTE_IMAGE_BYTES = 12 * 1024 * 1024

/**
 * Safely fetches up to `maxCount` remote recipe images on the server (with SSRF checks),
 * filters out tiny icons/non-images, and resizes them to lightweight WebP data URLs
 * so the draft editor can preview them without CORS/hotlink issues or orphan uploads.
 */
export async function fetchRemoteImagesAsDataUrls(
  imageUrls: string[],
  maxCount = 4,
): Promise<ImportedRemoteImage[]> {
  const targets = imageUrls.slice(0, maxCount)
  if (targets.length === 0) return []

  const results = await Promise.allSettled(
    targets.map(async (rawUrl, idx): Promise<ImportedRemoteImage | null> => {
      let parsed: URL
      try {
        parsed = new URL(rawUrl)
      } catch {
        return null
      }
      if (
        (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
        isBlockedHost(parsed.hostname)
      ) {
        return null
      }

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 8_000)
      try {
        const res = await fetch(parsed.toString(), {
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (compatible; RecipesBot/1.0; +https://github.com/benaduggan/recipes)',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          },
        })

        if (!res.ok) return null

        // Re-check final URL after redirects for SSRF protection
        if (res.url) {
          try {
            const finalUrl = new URL(res.url)
            if (isBlockedHost(finalUrl.hostname)) return null
          } catch {
            return null
          }
        }

        const contentType = res.headers.get('content-type')?.toLowerCase() ?? ''
        if (contentType && !contentType.startsWith('image/')) return null
        if (contentType.includes('svg')) return null

        const contentLength = Number(res.headers.get('content-length') || 0)
        if (contentLength > MAX_REMOTE_IMAGE_BYTES) return null

        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length === 0 || buf.length > MAX_REMOTE_IMAGE_BYTES) return null

        const meta = await sharp(buf).metadata()
        if (!meta.width || !meta.height || meta.width < 160 || meta.height < 120) {
          return null
        }

        const resized = await sharp(buf)
          .rotate()
          .resize({
            width: 1400,
            height: 1400,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer()

        const baseName =
          parsed.pathname
            .split('/')
            .pop()
            ?.replace(/[^a-zA-Z0-9._-]/g, '')
            .replace(/\.[a-z0-9]+$/i, '') || `imported-photo-${idx + 1}`

        return {
          name: `${baseName}.webp`,
          dataUrl: `data:image/webp;base64,${resized.toString('base64')}`,
        }
      } catch {
        return null
      } finally {
        clearTimeout(timeout)
      }
    }),
  )

  return results
    .filter(
      (r): r is PromiseFulfilledResult<ImportedRemoteImage | null> =>
        r.status === 'fulfilled' && r.value !== null,
    )
    .map((r) => r.value as ImportedRemoteImage)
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
          'Mozilla/5.0 (compatible; RecipesBot/1.0; +https://github.com/benaduggan/recipes)',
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
