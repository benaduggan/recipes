export type HeroImageFitMode =
  | 'cover'
  | 'contain-pillarbox'
  | 'contain-letterbox'
  | 'contain-auto'

export interface HeroImageDimensions {
  width: number
  height: number
}

/**
 * Maximum aspect-ratio mismatch allowed before switching from full-bleed `object-cover`
 * to the ambient blurred-backdrop + uncropped foreground treatment.
 *
 * At 1.35, `object-cover` preserves at least ~74% of the image area (<= ~13% trimmed per side),
 * so natural-fit photos (e.g. 16:9 in a wide hero, or 4:3/3:2 in a 16:10 card) fill edge-to-edge,
 * while portrait (3:4, 9:16), square (1:1 in wide hero), and panoramic shots stay uncropped.
 */
export const DEFAULT_COVER_MAX_MISMATCH = 1.35

export function chooseHeroImageFitMode(
  image: HeroImageDimensions | null | undefined,
  container: HeroImageDimensions | null | undefined,
  maxCoverMismatch = DEFAULT_COVER_MAX_MISMATCH,
): HeroImageFitMode {
  if (
    !image ||
    !container ||
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height) ||
    !Number.isFinite(container.width) ||
    !Number.isFinite(container.height) ||
    image.width <= 0 ||
    image.height <= 0 ||
    container.width <= 0 ||
    container.height <= 0
  ) {
    return 'contain-auto'
  }

  const imageRatio = image.width / image.height
  const containerRatio = container.width / container.height
  const mismatch = Math.max(containerRatio / imageRatio, imageRatio / containerRatio)

  if (mismatch <= maxCoverMismatch) {
    return 'cover'
  }

  return imageRatio < containerRatio ? 'contain-pillarbox' : 'contain-letterbox'
}
