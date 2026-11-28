import { describe, expect, it } from 'vitest'
import { extractRecipeFromHtml, isBlockedHost } from '@/server/url-fetcher'

describe('URL recipe extractor & SSRF guard', () => {
  it('blocks localhost, RFC1918, Tailscale CGNAT, and link-local addresses', () => {
    expect(isBlockedHost('localhost')).toBe(true)
    expect(isBlockedHost('127.0.0.1')).toBe(true)
    expect(isBlockedHost('10.0.0.5')).toBe(true)
    expect(isBlockedHost('192.168.1.10')).toBe(true)
    expect(isBlockedHost('172.16.0.1')).toBe(true)
    expect(isBlockedHost('169.254.169.254')).toBe(true)
    expect(isBlockedHost('100.89.0.69')).toBe(true)
    expect(isBlockedHost('::1')).toBe(true)
    expect(isBlockedHost('www.seriouseats.com')).toBe(false)
  })

  it('extracts schema.org JSON-LD Recipe from @graph', () => {
    const html = `<!doctype html>
    <html>
      <head>
        <title>Blog Post</title>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "WebPage", "name": "Ignored" },
              {
                "@type": "Recipe",
                "name": "Brown Butter Cookies",
                "recipeYield": "24 cookies",
                "recipeIngredient": ["1 cup butter", "2 cups flour"],
                "recipeInstructions": [
                  { "@type": "HowToStep", "text": "Brown the butter." },
                  { "@type": "HowToStep", "text": "Bake at 350F for 11 minutes." }
                ]
              }
            ]
          }
        </script>
      </head>
      <body><p>Long life story...</p></body>
    </html>`

    const res = extractRecipeFromHtml(html, 'https://example.com/cookies')
    expect(res.strategy).toBe('json-ld')
    expect(res.title).toBe('Brown Butter Cookies')
    expect(res.content).toContain('1 cup butter')
    expect(res.content).toContain('Brown the butter.')
  })

  it('falls back to Readability when no JSON-LD Recipe exists', () => {
    const html = `<!doctype html>
    <html>
      <head><title>Grandma Soup</title></head>
      <body>
        <nav>Menu Home Contact</nav>
        <article>
          <h1>Grandma's Tomato Soup</h1>
          <p>Ingredients: 2 cans crushed tomatoes, 1 onion, 2 tbsp butter, 2 cups broth.</p>
          <p>Simmer everything together for 30 minutes and blend until silky smooth.</p>
        </article>
      </body>
    </html>`

    const res = extractRecipeFromHtml(html, 'https://example.com/soup')
    expect(res.strategy).toBe('readability')
    expect(res.content).toContain('crushed tomatoes')
  })
})
