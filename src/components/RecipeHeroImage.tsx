import React, { useEffect, useRef, useState } from 'react'
import {
  chooseHeroImageFitMode,
  type HeroImageDimensions,
} from '@/lib/hero-image'
import { cn } from '@/lib/utils'

interface RecipeHeroImageProps {
  src: string
  /** Optional lighter/thumbnail URL used for the blurred ambient backdrop. Defaults to `src`. */
  backdropSrc?: string
  alt: string
  variant: 'hero' | 'card'
  loading?: 'eager' | 'lazy'
  onClick?: () => void
  className?: string
  children?: React.ReactNode
}

/**
 * Adaptive recipe photo stage that works cleanly across portrait, square,
 * landscape, and panoramic aspect ratios:
 * - When the photo's aspect ratio closely matches the container, fills edge-to-edge (`object-cover`).
 * - When the photo would otherwise be heavily cropped (e.g. 3:4 / 9:16 phone portraits or wide
 *   panoramas), renders a zoomed, blurred, warmly-tinted duplicate backdrop behind the uncropped
 *   foreground photo so the full dish remains visible while filling the entire region.
 */
export function RecipeHeroImage({
  src,
  backdropSrc,
  alt,
  variant,
  loading,
  onClick,
  className,
  children,
}: RecipeHeroImageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  const [imageSize, setImageSize] = useState<HeroImageDimensions | null>(null)
  const [containerSize, setContainerSize] = useState<HeroImageDimensions | null>(null)

  // Reset image dimensions when src changes, and read immediately if already cached
  useEffect(() => {
    const img = imgRef.current
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setImageSize({ width: img.naturalWidth, height: img.naturalHeight })
    } else {
      setImageSize(null)
    }
  }, [src])

  // Track container dimensions so fit adapts smoothly across breakpoints & window resizes
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize((prev) =>
          prev &&
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height },
        )
      }
    }

    update()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const fitMode = chooseHeroImageFitMode(imageSize, containerSize)
  const isAmbient = fitMode !== 'cover'
  const isHero = variant === 'hero'
  const bgSrc = backdropSrc || src

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setImageSize({ width: img.naturalWidth, height: img.naturalHeight })
    }
  }

  const foregroundAspectStyle: React.CSSProperties | undefined =
    isAmbient && imageSize
      ? { aspectRatio: `${imageSize.width} / ${imageSize.height}` }
      : undefined

  return (
    <div
      ref={containerRef}
      onClick={onClick}
      className={cn(
        'relative isolate w-full overflow-hidden bg-cream-deep',
        isHero
          ? 'group/hero h-[300px] sm:h-[380px] md:h-[440px]'
          : 'aspect-[16/10]',
        onClick && 'cursor-zoom-in',
        className,
      )}
    >
      {/* Blurred ambient backdrop layer (shown whenever the foreground is letterboxed or pillarboxed) */}
      {isAmbient && (
        <>
          <img
            src={bgSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            loading={loading}
            className={cn(
              'pointer-events-none absolute inset-0 h-full w-full select-none object-cover',
              isHero
                ? 'scale-125 blur-2xl brightness-[0.74] saturate-[1.15]'
                : 'scale-125 blur-xl brightness-[0.76] saturate-[1.12]',
            )}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-espresso/20"
          />
        </>
      )}

      {/* Sharp foreground photo (stable DOM wrapper avoids remount flicker when fitMode resolves) */}
      <div className="relative z-10 flex h-full w-full items-center justify-center">
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          loading={loading}
          onLoad={handleLoad}
          style={foregroundAspectStyle}
          className={cn(
            'transition duration-500',
            isAmbient
              ? cn(
                  'object-contain',
                  fitMode === 'contain-pillarbox' && 'h-full w-auto max-w-full',
                  fitMode === 'contain-letterbox' && 'h-auto w-full max-h-full',
                  fitMode === 'contain-auto' && 'max-h-full max-w-full',
                  isHero
                    ? 'shadow-[0_0_40px_rgba(43,29,20,0.45)] ring-1 ring-paper/15 group-hover/hero:scale-[1.015]'
                    : 'shadow-[0_0_24px_rgba(43,29,20,0.38)] ring-1 ring-paper/15 group-hover:scale-[1.03]',
                )
              : cn(
                  'h-full w-full object-cover',
                  isHero ? 'group-hover/hero:scale-[1.01]' : 'group-hover:scale-105',
                ),
          )}
        />
      </div>

      {/* Subtle bottom edge vignette on hero banner (keeps photo bright while giving pills contrast) */}
      {isHero && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 bg-gradient-to-t from-espresso/30 to-transparent"
        />
      )}

      {children}
    </div>
  )
}
