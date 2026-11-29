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

  it('extracts and deduplicates recipe images from JSON-LD, og:image, and article img while filtering blocked/logo URLs', () => {
    const jsonLdHtml = `<!doctype html>
    <html>
      <head>
        <meta property="og:image" content="https://cdn.example.com/cookies-16x9.jpg" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Recipe",
            "name": "Cookies",
            "image": [
              { "@type": "ImageObject", "url": "https://cdn.example.com/cookies-500x500.jpg", "width": 500 },
              { "@type": "ImageObject", "url": "https://cdn.example.com/cookies-1200x900.jpg", "width": 1200 },
              "https://cdn.example.com/cookies-process.jpg",
              "http://127.0.0.1/secret.jpg",
              "https://cdn.example.com/site-logo.png"
            ],
            "recipeIngredient": ["1 cup flour"],
            "recipeInstructions": ["Bake."]
          }
        </script>
      </head>
      <body></body>
    </html>`

    const res = extractRecipeFromHtml(jsonLdHtml, 'https://example.com/cookies')
    // Picks highest-res cookies crop (1200x900), deduplicates 500x500 and og:image 16x9 crop,
    // keeps distinct process photo, skips localhost SSRF and logo
    expect(res.imageUrls).toEqual([
      'https://cdn.example.com/cookies-1200x900.jpg',
      'https://cdn.example.com/cookies-process.jpg',
    ])

    const fallbackHtml = `<!doctype html>
    <html>
      <head><title>Soup</title></head>
      <body>
        <article>
          <img src="/images/avatar-small.jpg" width="80" height="80" />
          <img src="/images/soup-bowl.jpg" width="800" height="600" />
          <p>Ingredients: tomatoes, onions, butter, broth. Simmer for 30 minutes and blend smooth.</p>
        </article>
      </body>
    </html>`

    const fallback = extractRecipeFromHtml(fallbackHtml, 'https://example.com/recipes/soup')
    expect(fallback.imageUrls).toEqual(['https://example.com/images/soup-bowl.jpg'])
  })
})
