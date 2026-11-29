import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  useHoverPopover,
} from '@/components/ui/popover'
import type { Tag } from '@/lib/types'
import { cn } from '@/lib/utils'

interface TagsPeekPopoverProps {
  recipeTitle: string
  tags: Tag[]
}

export function TagsPeekPopover({ recipeTitle, tags }: TagsPeekPopoverProps) {
  const { open, rootProps, triggerProps, contentProps } = useHoverPopover()

  if (tags.length === 0) return null

  const ariaLabel = `Show ${tags.length} more ${tags.length === 1 ? 'tag' : 'tags'} for ${recipeTitle}`

  return (
    <Popover {...rootProps}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          {...triggerProps}
          className={cn(
            'inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rust/40',
            open
              ? 'bg-rust-soft text-rust'
              : 'bg-cream/60 text-espresso-muted hover:bg-rust-soft hover:text-rust',
          )}
        >
          +{tags.length}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={6}
        collisionPadding={12}
        {...contentProps}
        className="w-auto max-w-64 p-3"
      >
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
          More tags
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center rounded-full bg-cream px-2 py-0.5 text-[11px] font-medium text-espresso-soft"
            >
              #{tag.name}
            </span>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Computes how many tags fit within `maxLines` rows of `containerWidth`, reserving room
 * for a `+N` overflow badge only when all tags don't already fit.
 */
export function computeVisibleTagCount(
  tagWidths: number[],
  containerWidth: number,
  badgeWidth: number,
  gapPx = 4,
  maxLines = 2,
): number {
  if (tagWidths.length === 0 || containerWidth <= 0) return tagWidths.length

  const fits = (count: number, withBadge: boolean): boolean => {
    let line = 1
    let x = 0

    const place = (w: number) => {
      if (x === 0) {
        x = w
      } else if (x + gapPx + w <= containerWidth + 0.5) {
        x += gapPx + w
      } else {
        line += 1
        x = w
      }
    }

    for (let i = 0; i < count; i++) {
      place(tagWidths[i])
      if (line > maxLines) return false
    }
    if (withBadge) {
      place(badgeWidth)
      if (line > maxLines) return false
    }
    return true
  }

  // If every tag fits naturally without an overflow pill, render all of them!
  if (fits(tagWidths.length, false)) return tagWidths.length

  // Otherwise pick the largest prefix that still leaves room for the "+N" pill
  for (let k = tagWidths.length - 1; k >= 1; k--) {
    if (fits(k, true)) return k
  }
  return 1
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect

interface CardTagListProps {
  recipeTitle: string
  tags: Tag[]
  maxLines?: number
}

/**
 * Renders recipe tags up to `maxLines`, dynamically measuring actual rendered tag widths
 * via ResizeObserver so `+N` only appears when tags genuinely overflow.
 */
export function CardTagList({ recipeTitle, tags, maxLines = 1 }: CardTagListProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [visibleCount, setVisibleCount] = useState<number>(tags.length)

  const tagSignature = tags.map((t) => `${t.id}:${t.name}`).join('|')

  const recalculate = useCallback(() => {
    const container = containerRef.current
    const measure = measureRef.current
    if (!container || !measure) return

    const containerWidth = container.getBoundingClientRect().width
    if (containerWidth <= 0) return

    const tagEls = Array.from(measure.querySelectorAll<HTMLElement>('[data-measure-tag]'))
    const badgeEl = measure.querySelector<HTMLElement>('[data-measure-badge]')
    if (tagEls.length !== tags.length) return

    const tagWidths = tagEls.map((el) => el.getBoundingClientRect().width)
    const badgeWidth = badgeEl ? badgeEl.getBoundingClientRect().width : 32

    const nextCount = computeVisibleTagCount(tagWidths, containerWidth, badgeWidth, 4, maxLines)
    setVisibleCount((prev) => (prev === nextCount ? prev : nextCount))
  }, [tags.length, maxLines])

  useIsomorphicLayoutEffect(() => {
    recalculate()
  }, [recalculate, tagSignature])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(() => {
      recalculate()
    })
    observer.observe(container)

    // Re-measure once web fonts finish loading so metrics stay exact
    let active = true
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) recalculate()
      })
    }

    return () => {
      active = false
      observer.disconnect()
    }
  }, [recalculate])

  if (tags.length === 0) return null

  const shown = tags.slice(0, visibleCount)
  const hidden = tags.slice(visibleCount)

  return (
    <div ref={containerRef} className="relative mt-3">
      {/* Hidden measurement strip matching exact tag pill typography/padding */}
      <div
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 flex flex-nowrap gap-1 overflow-hidden whitespace-nowrap"
      >
        {tags.map((tag) => (
          <span
            key={tag.id}
            data-measure-tag
            className="inline-flex shrink-0 items-center rounded-full bg-cream px-2 py-0.5 text-[11px] font-medium"
          >
            #{tag.name}
          </span>
        ))}
        <span
          data-measure-badge
          className="inline-flex shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-medium"
        >
          +{Math.max(tags.length, 9)}
        </span>
      </div>

      {/* Actual rendered tags */}
      <div
        className={cn(
          'flex items-center gap-1',
          maxLines === 1 ? 'flex-nowrap overflow-hidden' : 'flex-wrap',
        )}
      >
        {shown.map((tag) => (
          <span
            key={tag.id}
            className={cn(
              'rounded-full bg-cream px-2 py-0.5 text-[11px] font-medium text-espresso-soft',
              maxLines === 1 && shown.length === 1
                ? 'block min-w-0 max-w-full truncate'
                : 'inline-flex shrink-0 items-center whitespace-nowrap',
            )}
          >
            #{tag.name}
          </span>
        ))}
        {hidden.length > 0 && (
          <span className="relative z-20 inline-flex shrink-0 items-center">
            <TagsPeekPopover recipeTitle={recipeTitle} tags={hidden} />
          </span>
        )}
      </div>
    </div>
  )
}
