import React, { useEffect } from 'react'
import { ChevronLeft, ChevronRight, Star, X } from 'lucide-react'

export interface LightboxPhoto {
  id: string
  src: string
  caption: string | null
  uploadedBy?: string
  isHero?: boolean
}

interface LightboxProps {
  photos: LightboxPhoto[]
  activeIndex: number | null
  onClose: () => void
  onChangeIndex: (index: number) => void
  onPromoteToHero?: (photoId: string) => void
}

export function Lightbox({
  photos,
  activeIndex,
  onClose,
  onChangeIndex,
  onPromoteToHero,
}: LightboxProps) {
  useEffect(() => {
    if (activeIndex === null) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && photos.length > 1) {
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length)
      }
      if (e.key === 'ArrowRight' && photos.length > 1) {
        onChangeIndex((activeIndex + 1) % photos.length)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [activeIndex, photos.length, onClose, onChangeIndex])

  if (activeIndex === null || !photos[activeIndex]) return null
  const photo = photos[activeIndex]

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-espresso/92 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Photo lightbox"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 rounded-full bg-paper/15 p-2.5 text-paper transition hover:bg-paper/25"
        aria-label="Close photo viewer"
      >
        <X className="h-6 w-6" />
      </button>

      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChangeIndex((activeIndex - 1 + photos.length) % photos.length)
            }}
            className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-paper/15 p-2.5 text-paper transition hover:bg-paper/25"
            aria-label="Previous photo"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChangeIndex((activeIndex + 1) % photos.length)
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-paper/15 p-2.5 text-paper transition hover:bg-paper/25"
            aria-label="Next photo"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      <div
        className="flex max-h-[85dvh] max-w-5xl flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={photo.src}
          alt={photo.caption || 'Recipe photo'}
          className="max-h-[75dvh] max-w-full rounded-xl object-contain shadow-2xl"
        />

        <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-cream/90">
          {photo.caption && <span className="font-medium">{photo.caption}</span>}
          {photo.uploadedBy && (
            <span className="text-cream/65">Photo by {photo.uploadedBy}</span>
          )}
          {photos.length > 1 && (
            <span className="text-cream/60">
              {activeIndex + 1} / {photos.length}
            </span>
          )}
          {onPromoteToHero && !photo.isHero && (
            <button
              type="button"
              onClick={() => onPromoteToHero(photo.id)}
              className="inline-flex items-center gap-1.5 rounded-full bg-butter px-3 py-1 text-xs font-semibold text-espresso transition hover:bg-butter/90"
            >
              <Star className="h-3.5 w-3.5" />
              Set as Hero Photo
            </button>
          )}
          {photo.isHero && (
            <span className="inline-flex items-center gap-1 rounded-full bg-butter/25 px-3 py-1 text-xs font-medium text-butter">
              <Star className="h-3.5 w-3.5 fill-current" />
              Hero Photo
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
