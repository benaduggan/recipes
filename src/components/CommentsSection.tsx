import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  Check,
  Edit3,
  GitFork,
  MessageSquareHeart,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import type { Comment, Photo } from '@/lib/types'
import { setUnsavedEditsDirty } from '@/lib/auth-recovery'
import { formatRelativeDate } from '@/lib/utils'
import { useAppContext } from './AppContext'
import { Lightbox, type LightboxPhoto } from './Lightbox'
import {
  createCommentFn,
  deleteCommentFn,
  promotePhotoToHeroFn,
  updateCommentFn,
} from '@/server/fns'

interface CommentsSectionProps {
  recipeId: string
  rootRecipeId?: string
  activeRemixLabel?: string | null
  hasRemixes?: boolean
  heroPhotoId: string | null
  comments: Comment[]
  onSelectRecipeVersion?: (targetRecipeId: string) => void
  onUpdated: () => Promise<void> | void
}

export function CommentsSection({
  recipeId,
  rootRecipeId,
  activeRemixLabel = null,
  hasRemixes = false,
  heroPhotoId,
  comments,
  onSelectRecipeVersion,
  onUpdated,
}: CommentsSectionProps) {
  const { authorName, authManaged, ensureAuthorName, openAuthorPrompt } = useAppContext()
  const [body, setBody] = useState('')
  const [pendingFiles, setPendingFiles] = useState<Array<{ file: File; previewUrl: string }>>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')

  const [lightboxPhotos, setLightboxPhotos] = useState<LightboxPhoto[]>([])
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const hasCommentDraft =
    body.trim().length > 0 || pendingFiles.length > 0 || editingId !== null
  useEffect(() => {
    setUnsavedEditsDirty('comments-form', hasCommentDraft)
    return () => {
      setUnsavedEditsDirty('comments-form', false)
    }
  }, [hasCommentDraft])

  const allCommentPhotos = useMemo(() => {
    const flat: LightboxPhoto[] = []
    for (const c of comments) {
      for (const p of c.photos) {
        flat.push({
          id: p.id,
          src: `/api/uploads/${p.filePath}`,
          caption: p.caption || c.body.slice(0, 120),
          uploadedBy: c.authorName,
          isHero: p.id === heroPhotoId,
        })
      }
    }
    return flat
  }, [comments, heroPhotoId])

  const openPhotoLightbox = (photo: Photo) => {
    const idx = allCommentPhotos.findIndex((p) => p.id === photo.id)
    setLightboxPhotos(allCommentPhotos)
    setLightboxIndex(idx >= 0 ? idx : 0)
  }

  const handleSelectFiles = (files: FileList | null) => {
    if (!files) return
    const remainingSlots = Math.max(0, 4 - pendingFiles.length)
    const selected = Array.from(files).slice(0, remainingSlots)
    const next = selected.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    setPendingFiles((prev) => [...prev, ...next])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const removePendingFile = (idx: number) => {
    setPendingFiles((prev) => {
      const target = prev[idx]
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((_, i) => i !== idx)
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim() && pendingFiles.length === 0) return

    const name = await ensureAuthorName('Sign your name to post your note or photo')
    if (!name) return

    setSubmitting(true)
    setError(null)
    try {
      // Upload attached photos first
      const uploadedPhotoIds: string[] = []
      for (const item of pendingFiles) {
        const fd = new FormData()
        fd.append('file', item.file)
        fd.append('recipeId', recipeId)
        fd.append('uploadedBy', name)
        const res = await fetch('/api/uploads', { method: 'POST', body: fd })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || 'Failed to upload photo')
        }
        const { photo } = (await res.json()) as { photo: Photo }
        uploadedPhotoIds.push(photo.id)
      }

      await createCommentFn({
        data: {
          recipeId,
          authorName: name,
          body: body.trim() || 'Made this!',
          photoIds: uploadedPhotoIds,
        },
      })

      pendingFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl))
      setPendingFiles([])
      setBody('')
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post comment')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveEdit = async (commentId: string) => {
    if (!editBody.trim()) return
    try {
      await updateCommentFn({ data: { commentId, body: editBody.trim() } })
      setEditingId(null)
      setEditBody('')
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update comment')
    }
  }

  const handleDelete = async (commentId: string) => {
    if (!window.confirm('Delete this note?')) return
    try {
      await deleteCommentFn({ data: { commentId } })
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment')
    }
  }

  const handlePromoteHero = async (photoId: string) => {
    try {
      await promotePhotoToHeroFn({ data: { recipeId, photoId } })
      setLightboxIndex(null)
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set hero photo')
    }
  }

  return (
    <section className="recipe-paper mt-8 rounded-3xl p-4 sm:p-8" aria-labelledby="comments-heading">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <MessageSquareHeart className="h-5 w-5 shrink-0 text-rust" />
          <h2 id="comments-heading" className="font-display text-xl font-semibold text-espresso sm:text-2xl">
            Kitchen Notes &amp; &ldquo;I Made This&rdquo; Log
          </h2>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-cream-deep px-3 py-1 text-xs font-semibold text-espresso-soft">
          {comments.length} {comments.length === 1 ? 'note' : 'notes'}
        </span>
      </div>

      {/* Chronological Feed */}
      {comments.length === 0 ? (
        <p className="mb-6 rounded-2xl border border-dashed border-border-warm bg-cream/40 px-4 py-6 text-center text-sm text-espresso-muted">
          No cooking notes yet. Be the first to share how it turned out or drop a photo!
        </p>
      ) : (
        <div className="mb-7 space-y-4">
          {comments.map((comment) => {
            const isEditing = editingId === comment.id
            return (
              <div
                key={comment.id}
                className="rounded-2xl border border-border-warm bg-cream/45 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-butter-soft font-display text-xs font-bold text-espresso">
                      {comment.authorName.charAt(0).toUpperCase()}
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="break-words text-sm font-semibold text-espresso">
                        {comment.authorName}
                      </span>
                      <span className="text-xs text-espresso-muted">
                        {formatRelativeDate(comment.createdAt)}
                      </span>
                      {hasRemixes && onSelectRecipeVersion && (comment.recipeLabel || (rootRecipeId && comment.recipeId === rootRecipeId && activeRemixLabel)) && (
                        <button
                          type="button"
                          onClick={() => onSelectRecipeVersion(comment.recipeId)}
                          title={
                            comment.recipeLabel
                              ? `Switch to ${comment.recipeLabel} remix`
                              : 'Switch to Original recipe'
                          }
                          className={`inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                            comment.recipeId === recipeId
                              ? 'border-plum/35 bg-plum-soft text-plum'
                              : 'border-border-warm bg-paper text-espresso-soft hover:border-plum/45 hover:bg-plum-soft/60 hover:text-plum'
                          }`}
                        >
                          <GitFork className="h-2.5 w-2.5 shrink-0 text-plum" />
                          <span className="truncate">{comment.recipeLabel || 'Original'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(comment.id)
                        setEditBody(comment.body)
                      }}
                      className="rounded-lg p-1.5 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
                      aria-label="Edit note"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(comment.id)}
                      className="rounded-lg p-1.5 text-espresso-muted hover:bg-rust-soft hover:text-rust"
                      aria-label="Delete note"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-3 space-y-2">
                    <textarea
                      rows={3}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full rounded-xl border border-border-warm bg-paper p-3 text-sm text-espresso focus:border-rust focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-espresso-soft hover:bg-cream-deep"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(comment.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rust px-3 py-1.5 text-xs font-semibold text-paper hover:bg-rust-dark"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-espresso">
                    {comment.body}
                  </p>
                )}

                {comment.photos.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {comment.photos.map((photo) => {
                      const isHero = photo.id === heroPhotoId
                      return (
                        <div
                          key={photo.id}
                          className="group relative aspect-square overflow-hidden rounded-xl border border-border-warm bg-cream-deep"
                        >
                          <img
                            src={`/api/uploads/${photo.thumbPath}`}
                            alt={photo.caption || `Photo by ${comment.authorName}`}
                            loading="lazy"
                            onClick={() => openPhotoLightbox(photo)}
                            className="h-full w-full cursor-zoom-in object-cover transition duration-300 group-hover:scale-105"
                          />
                          {!isHero ? (
                            <button
                              type="button"
                              onClick={() => handlePromoteHero(photo.id)}
                              title="Promote to recipe hero photo"
                              className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-espresso/80 px-2 py-1 text-[10px] font-semibold text-cream opacity-100 backdrop-blur-xs transition hover:bg-espresso focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                            >
                              <Star className="h-3 w-3 text-butter" />
                              Hero
                            </button>
                          ) : (
                            <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-butter px-2 py-0.5 text-[10px] font-semibold text-espresso">
                              <Star className="h-2.5 w-2.5 fill-current" />
                              Hero
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* New Comment Form */}
      <form onSubmit={handleSubmit} className="rounded-2xl border border-border-warm bg-paper p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-espresso-muted">
          <span className="flex items-center gap-1.5">
            {activeRemixLabel ? (
              <>
                Posting note on
                <span className="inline-flex items-center gap-1 rounded-full bg-plum-soft px-2 py-0.5 font-semibold text-plum">
                  <GitFork className="h-3 w-3" />
                  {activeRemixLabel}
                </span>
              </>
            ) : (
              'Share tweaks, bake times, or photos from your kitchen'
            )}
          </span>
          {authorName && (
            <span>
              Posting as <strong className="text-espresso">{authorName}</strong>
              {!authManaged && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={() => openAuthorPrompt('Update your display name')}
                    className="text-rust hover:underline"
                  >
                    (change)
                  </button>
                </>
              )}
            </span>
          )}
        </div>

        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Made a double batch for Thanksgiving — baked 58 minutes at 365°F and it came out golden..."
          className="w-full rounded-xl border border-border-warm bg-cream/40 px-3.5 py-2.5 text-sm text-espresso placeholder:text-espresso-muted/70 focus:border-rust focus:bg-paper focus:outline-none"
        />

        {pendingFiles.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {pendingFiles.map((item, idx) => (
              <div key={item.previewUrl} className="relative h-20 w-20 overflow-hidden rounded-xl border border-border-warm">
                <img
                  src={item.previewUrl}
                  alt="Upload preview"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removePendingFile(idx)}
                  className="absolute right-1 top-1 rounded-full bg-espresso/80 p-0.5 text-paper hover:bg-espresso"
                  aria-label="Remove photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {error && (
          <p className="mt-2 text-xs font-medium text-rust">{error}</p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => handleSelectFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={pendingFiles.length >= 4}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-cream/70 px-3 py-2 text-xs font-semibold text-espresso-soft transition hover:bg-cream-deep disabled:opacity-40"
            >
              <Camera className="h-4 w-4 text-rust" />
              Add Photos ({pendingFiles.length}/4)
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || (!body.trim() && pendingFiles.length === 0)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rust px-4 py-2 text-sm font-semibold text-paper transition hover:bg-rust-dark disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Posting…' : 'Post Note'}
          </button>
        </div>
      </form>

      <Lightbox
        photos={lightboxPhotos}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
        onPromoteToHero={handlePromoteHero}
      />
    </section>
  )
}
