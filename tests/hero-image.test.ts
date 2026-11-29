import { describe, expect, it } from 'vitest'
import { chooseHeroImageFitMode } from '@/lib/hero-image'

describe('chooseHeroImageFitMode', () => {
  const desktopHero = { width: 976, height: 440 } // ~2.22:1
  const mobileHero = { width: 390, height: 300 } // 1.30:1
  const homeCard = { width: 320, height: 200 } // 1.60:1 (16:10)

  it('uses ambient pillarbox treatment for portrait photos (3:4 and 9:16)', () => {
    const portrait34 = { width: 1200, height: 1600 } // 0.75:1 (phone portrait)
    const portrait916 = { width: 900, height: 1600 } // 0.5625:1

    expect(chooseHeroImageFitMode(portrait34, desktopHero)).toBe('contain-pillarbox')
    expect(chooseHeroImageFitMode(portrait34, mobileHero)).toBe('contain-pillarbox')
    expect(chooseHeroImageFitMode(portrait34, homeCard)).toBe('contain-pillarbox')

    expect(chooseHeroImageFitMode(portrait916, desktopHero)).toBe('contain-pillarbox')
    expect(chooseHeroImageFitMode(portrait916, mobileHero)).toBe('contain-pillarbox')
    expect(chooseHeroImageFitMode(portrait916, homeCard)).toBe('contain-pillarbox')
  })

  it('uses ambient pillarbox for square photos in wide containers, cover on near-square mobile hero', () => {
    const square = { width: 1000, height: 1000 } // 1:1

    expect(chooseHeroImageFitMode(square, desktopHero)).toBe('contain-pillarbox')
    expect(chooseHeroImageFitMode(square, homeCard)).toBe('contain-pillarbox')
    expect(chooseHeroImageFitMode(square, mobileHero)).toBe('cover')
  })

  it('uses full-bleed cover when landscape aspect ratios closely match the container', () => {
    const landscape43 = { width: 1600, height: 1200 } // 1.33:1
    const landscape32 = { width: 1500, height: 1000 } // 1.50:1
    const widescreen169 = { width: 1600, height: 900 } // 1.78:1

    expect(chooseHeroImageFitMode(widescreen169, desktopHero)).toBe('cover')
    expect(chooseHeroImageFitMode(widescreen169, homeCard)).toBe('cover')
    expect(chooseHeroImageFitMode(landscape32, homeCard)).toBe('cover')
    expect(chooseHeroImageFitMode(landscape43, homeCard)).toBe('cover')
    expect(chooseHeroImageFitMode(landscape43, mobileHero)).toBe('cover')

    // 4:3 in a very wide 2.22:1 desktop hero would crop ~40%, so it gets pillarboxed
    expect(chooseHeroImageFitMode(landscape43, desktopHero)).toBe('contain-pillarbox')
  })

  it('uses ambient letterbox treatment for ultra-wide panoramas', () => {
    const panorama = { width: 2400, height: 700 } // ~3.43:1

    expect(chooseHeroImageFitMode(panorama, desktopHero)).toBe('contain-letterbox')
    expect(chooseHeroImageFitMode(panorama, mobileHero)).toBe('contain-letterbox')
    expect(chooseHeroImageFitMode(panorama, homeCard)).toBe('contain-letterbox')
  })

  it('falls back safely to contain-auto when dimensions are missing or invalid', () => {
    expect(chooseHeroImageFitMode(null, desktopHero)).toBe('contain-auto')
    expect(chooseHeroImageFitMode({ width: 1200, height: 1600 }, null)).toBe('contain-auto')
    expect(chooseHeroImageFitMode({ width: 0, height: 100 }, desktopHero)).toBe('contain-auto')
    expect(chooseHeroImageFitMode({ width: 1200, height: 1600 }, { width: 0, height: 400 })).toBe(
      'contain-auto',
    )
  })
})
