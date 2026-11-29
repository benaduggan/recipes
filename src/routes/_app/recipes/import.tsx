import React, { useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Camera,
  FileText,
  Globe,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react'
import {
  createRecipeFn,
  getSettingsPageDataFn,
  ingestRecipeAiFn,
  listTagsFn,
} from '@/server/fns'
import {
  RecipeEditor,
  type RecipeEditorInitialData,
} from '@/components/RecipeEditor'
import type { RecipeInput } from '@/lib/types'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/_app/recipes/import')({
  loader: async () => {
    const [tags, settingsData] = await Promise.all([
      listTagsFn(),
      getSettingsPageDataFn(),
    ])
    return { tags, settings: settingsData.settings }
  },
  component: ImportRecipePage,
})

type ImportTab = 'text' | 'url' | 'photo'

async function fileToResizedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file'))
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 1400
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(String(reader.result))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.onerror = () => resolve(String(reader.result))
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function ImportRecipePage() {
  const { tags, settings } = Route.useLoaderData()
  const navigate = useNavigate()
  const router = useRouter()

  const [tab, setTab] = useState<ImportTab>('url')
  const [rawText, setRawText] = useState('')
  const [url, setUrl] = useState('')
  const [photoPreviews, setPhotoPreviews] = useState<Array<{ name: string; dataUrl: string }>>([])
  const [extracting, setExtracting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<RecipeEditorInitialData | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleSelectPhotos = async (files: FileList | null) => {
    if (!files) return
    const selected = Array.from(files).slice(0, Math.max(0, 4 - photoPreviews.length))
    const converted = await Promise.all(
      selected.map(async (f) => ({
        name: f.name,
        dataUrl: await fileToResizedDataUrl(f),
      })),
    )
    setPhotoPreviews((prev) => [...prev, ...converted])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault()
    setExtracting(true)
    setError(null)
    try {
      const res = await ingestRecipeAiFn({
        data: {
          mode: tab,
          text: tab === 'text' ? rawText : undefined,
          url: tab === 'url' ? url : undefined,
          images:
            tab === 'photo'
              ? photoPreviews.map((p) => ({ dataUrl: p.dataUrl }))
              : undefined,
        },
      })

      const ex = res.extracted
      setDraft({
        recipeType: ex.recipeType,
        title: ex.title,
        description: ex.description,
        notes: ex.notes,
        servings: ex.servings,
        servingsUnit: ex.servingsUnit,
        prepTimeMin: ex.prepTimeMin,
        cookTimeMin: ex.cookTimeMin,
        ovenTempF: ex.ovenTempF,
        panSize: ex.panSize,
        scalingNotes: ex.scalingNotes,
        altitudeEnabled: ex.altitudeEnabled,
        altitudeTempF: ex.altitudeTempF,
        altitudeCookTimeNote: ex.altitudeCookTimeNote,
        altitudeNotes: ex.altitudeNotes,
        sourceUrl: res.sourceUrl,
        tags: ex.tags,
        ingredients: ex.ingredients.map((i) => ({
          ...i,
          weightIsEstimated: i.weightGrams != null,
        })),
        steps: ex.steps,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI extraction failed')
    } finally {
      setExtracting(false)
    }
  }

  const handleSaveDraft = async (
    input: RecipeInput,
    pendingPhotos: Array<{ file: File; setAsHero: boolean }>,
  ) => {
    const created = await createRecipeFn({ data: input })
    for (const item of pendingPhotos) {
      const fd = new FormData()
      fd.append('file', item.file)
      fd.append('recipeId', created.id)
      fd.append('uploadedBy', input.authorName)
      fd.append('setAsHero', String(item.setAsHero))
      await fetch('/api/uploads', { method: 'POST', body: fd })
    }
    router.clearCache()
    await navigate({ to: '/recipes/$recipeId', params: { recipeId: created.id } })
  }

  // Human-in-the-loop review directly inside standard RecipeEditor
  if (draft) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Start over with another source
            </button>
            <h1 className="mt-1 font-display text-3xl font-semibold text-espresso">
              Review Imported Draft
            </h1>
            <p className="text-sm text-espresso-soft">
              Double-check quantities, gram weights, and steps below—nothing is saved until you click Save Recipe.
            </p>
          </div>
        </div>

        <RecipeEditor
          mode="create"
          initialData={draft}
          existingTags={tags}
          altitudeFt={settings.defaultAltitudeFt}
          onSubmit={handleSaveDraft}
          onCancel={() => setDraft(null)}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Recipes
        </Link>
        <h1 className="mt-1 font-display text-3xl font-semibold text-espresso">
          Import Recipe with AI
        </h1>
        <p className="mt-1 text-sm text-espresso-soft">
          Paste a recipe link, copy/paste raw text, or snap a cookbook page or index card.
          We&rsquo;ll parse structured ingredients, estimate gram weights, and open a draft for you to review.
        </p>
      </div>

      {!settings.aiConfigured && (
        <div className="rounded-2xl border border-butter bg-butter-soft p-4 text-sm text-espresso-soft">
          <strong className="font-semibold text-espresso">OpenRouter API key needed:</strong> Set{' '}
          <code className="rounded bg-paper px-1.5 py-0.5 font-mono text-xs">
            OPENROUTER_API_KEY
          </code>{' '}
          in your container environment to run AI extraction. You can always{' '}
          <Link to="/recipes/new" className="font-semibold text-rust underline">
            create a recipe manually
          </Link>
          .
        </div>
      )}

      <section className="recipe-paper rounded-3xl p-5 sm:p-7">
        {/* Mode Tabs */}
        <div className="mb-5 grid grid-cols-3 gap-2 rounded-2xl border border-border-warm bg-cream/70 p-1.5">
          {(
            [
              ['url', 'Paste URL', Globe],
              ['text', 'Paste Text', FileText],
              ['photo', 'Upload Photo(s)', Camera],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key)
                setError(null)
              }}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:text-sm',
                tab === key
                  ? 'bg-espresso text-paper shadow-xs'
                  : 'text-espresso-soft hover:text-espresso',
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleExtract} className="space-y-4">
          {tab === 'url' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Recipe Webpage URL
              </label>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.seriouseats.com/..."
                className="w-full rounded-xl border border-border-warm bg-cream/50 px-4 py-3 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-espresso-muted">
                Automatically extracts JSON-LD Recipe metadata or strips blog life-story boilerplate.
              </p>
            </div>
          )}

          {tab === 'text' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Raw Recipe Text
              </label>
              <textarea
                rows={9}
                required
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste a recipe from a text message, email, notes app, or website…"
                className="w-full rounded-xl border border-border-warm bg-cream/50 px-4 py-3 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
              />
            </div>
          )}

          {tab === 'photo' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-espresso-muted">
                Cookbook Pages, Handwritten Cards, or Screenshots (up to 4)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => handleSelectPhotos(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                disabled={photoPreviews.length >= 4}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-warm bg-cream/40 px-4 py-8 text-sm text-espresso-soft transition hover:border-rust hover:bg-butter-soft/30 disabled:opacity-40"
              >
                <Camera className="h-7 w-7 text-rust" />
                <span className="font-semibold text-espresso">
                  Tap to choose or snap photo(s)
                </span>
                <span className="text-xs text-espresso-muted">
                  Handwriting and multi-page spreads supported ({photoPreviews.length}/4)
                </span>
              </button>

              {photoPreviews.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {photoPreviews.map((p, idx) => (
                    <div
                      key={`${p.name}-${idx}`}
                      className="relative aspect-square overflow-hidden rounded-xl border border-border-warm"
                    >
                      <img src={p.dataUrl} alt={p.name} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoPreviews((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute right-1.5 top-1.5 rounded-full bg-espresso/80 p-1 text-paper"
                        aria-label="Remove photo"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rust/30 bg-rust-soft px-3.5 py-2.5 text-sm text-rust">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={
              extracting ||
              (tab === 'url' && !url.trim()) ||
              (tab === 'text' && !rawText.trim()) ||
              (tab === 'photo' && photoPreviews.length === 0)
            }
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rust px-5 py-3 text-sm font-semibold text-paper shadow-xs transition hover:bg-rust-dark disabled:opacity-40"
          >
            {extracting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Extracting structured recipe…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Extract &amp; Open Draft Editor
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  )
}
