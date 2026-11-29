import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Edit3,
  GitFork,
  History,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react'
import { z } from 'zod'
import {
  getRecipeFamilyFn,
  promotePhotoToHeroFn,
  softDeleteRecipeFn,
} from '@/server/fns'
import { RecipeCardView, type CookingState } from '@/components/RecipeCardView'
import { CommentsSection } from '@/components/CommentsSection'
import { ShareModal } from '@/components/ShareModal'
import { useAppContext } from '@/components/AppContext'
import { formatIngredientForDisplay } from '@/lib/density'
import { computeRemixDiff } from '@/lib/remix-diff'
import { cn } from '@/lib/utils'

const RecipeDetailSearchSchema = z.object({
  remix: z.string().optional(),
})

export const Route = createFileRoute('/_app/recipes/$recipeId')({
  validateSearch: (search) => RecipeDetailSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ remix: search.remix }),
  loader: async ({ params, deps }) => {
    return getRecipeFamilyFn({ data: { id: params.recipeId, remixId: deps.remix } })
  },
  component: RecipeDetailPage,
})

function RecipeDetailPage() {
  const { bundle: initialBundle, settings } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const { authorName, setLivePageContext, setAiConfigured } = useAppContext()

  const [bundle, setBundle] = useState(initialBundle)
  const [shareOpen, setShareOpen] = useState(false)
  const [cookingState, setCookingState] = useState<CookingState>({
    multiplier: 1,
    measureMode: 'volume',
    highAltitude: false,
  })

  useEffect(() => {
    setBundle(initialBundle)
    setAiConfigured(settings.aiConfigured)
  }, [initialBundle, settings.aiConfigured, setAiConfigured])

  const rootRecipe = bundle?.rootRecipe ?? null
  const activeRecipe = bundle?.activeRecipe ?? null
  const remixes = bundle?.remixes ?? []
  const sharedComments = bundle?.sharedComments ?? []
  const fallbackHeroPhoto = bundle?.fallbackHeroPhoto ?? null
  const isViewingRemix = Boolean(
    rootRecipe && activeRecipe && activeRecipe.id !== rootRecipe.id,
  )

  const remixBanner = useMemo(() => {
    if (!rootRecipe || !activeRecipe || activeRecipe.id === rootRecipe.id) return null
    return {
      label: activeRecipe.remixLabel || `${activeRecipe.createdBy}'s Remix`,
      note: activeRecipe.remixNote,
      authorName: activeRecipe.createdBy,
      diff: computeRemixDiff(rootRecipe, activeRecipe),
    }
  }, [rootRecipe, activeRecipe])

  // Sync live recipe cooking state into Sue drawer context
  useEffect(() => {
    if (!activeRecipe || !rootRecipe) {
      setLivePageContext(null)
      return
    }
    const activeIsRemix = activeRecipe.id !== rootRecipe.id
    setLivePageContext({
      kind: 'recipe',
      recipeId: activeRecipe.id,
      rootRecipeId: rootRecipe.id,
      remixLabel: activeIsRemix
        ? activeRecipe.remixLabel || `${activeRecipe.createdBy}'s Remix`
        : null,
      remixNote: activeIsRemix ? activeRecipe.remixNote : null,
      recipeType: activeRecipe.recipeType,
      title: activeRecipe.title,
      description: activeRecipe.description,
      notes: activeRecipe.notes,
      tags: activeRecipe.tags.map((t) => t.name),
      remixes: remixes.map((r) => ({
        id: r.id,
        remixLabel: r.remixLabel,
        remixNote: r.remixNote,
      })),
      baseServings: activeRecipe.servings,
      servingsUnit: activeRecipe.servingsUnit,
      multiplier: cookingState.multiplier,
      measureMode: cookingState.measureMode,
      highAltitude:
        activeRecipe.recipeType === 'drink' ? false : cookingState.highAltitude,
      altitudeFt: settings.defaultAltitudeFt,
      ovenTempF: activeRecipe.ovenTempF,
      altitudeTempF: activeRecipe.altitudeTempF,
      prepTimeMin: activeRecipe.prepTimeMin,
      cookTimeMin: activeRecipe.cookTimeMin,
      panSize: activeRecipe.panSize,
      scalingNotes: activeRecipe.scalingNotes,
      altitudeCookTimeNote: activeRecipe.altitudeCookTimeNote,
      altitudeNotes: activeRecipe.altitudeNotes,
      ingredients: activeRecipe.ingredients.map((ing) => {
        const fmt = formatIngredientForDisplay(
          ing,
          cookingState.multiplier,
          cookingState.measureMode,
          { recipeType: activeRecipe.recipeType },
        )
        return {
          display: [fmt.amountText, fmt.nameText].filter(Boolean).join(' '),
          name: ing.name,
          note: ing.note,
          altitudeNote: ing.altitudeNote,
          sectionHeader: ing.sectionHeader,
        }
      }),
      steps: activeRecipe.steps.map((s, idx) => ({
        number: idx + 1,
        sectionHeader: s.sectionHeader,
        body: s.body,
      })),
      recentComments: sharedComments.slice(-8).map((c) => ({
        authorName: c.authorName,
        body: c.recipeLabel ? `[${c.recipeLabel}] ${c.body}` : c.body,
        createdAt: c.createdAt,
      })),
    })

    return () => setLivePageContext(null)
  }, [
    activeRecipe,
    rootRecipe,
    remixes,
    sharedComments,
    cookingState,
    settings.defaultAltitudeFt,
    setLivePageContext,
  ])

  const handleCookingStateChange = useCallback((state: CookingState) => {
    setCookingState(state)
  }, [])

  const reloadFamily = async () => {
    if (!rootRecipe || !activeRecipe) return
    const fresh = await getRecipeFamilyFn({
      data: {
        id: rootRecipe.id,
        remixId: activeRecipe.id !== rootRecipe.id ? activeRecipe.id : undefined,
      },
    })
    setBundle(fresh.bundle)
  }

  const selectVersion = (targetRecipeId: string) => {
    if (!rootRecipe) return
    const isOriginal = targetRecipeId === rootRecipe.id
    void navigate({
      to: '/recipes/$recipeId',
      params: { recipeId: rootRecipe.id },
      search: isOriginal ? {} : { remix: targetRecipeId },
    })
  }

  const handleDelete = async () => {
    if (!activeRecipe || !rootRecipe) return
    const label = isViewingRemix
      ? `the "${activeRecipe.remixLabel || 'Remix'}" remix`
      : `"${activeRecipe.title}"`
    if (
      !window.confirm(
        `Move ${label} to Trash? You can restore it anytime from Settings → Recently Deleted.`,
      )
    ) {
      return
    }
    await softDeleteRecipeFn({
      data: { id: activeRecipe.id, authorName: authorName || undefined },
    })
    router.clearCache()
    if (isViewingRemix) {
      await navigate({
        to: '/recipes/$recipeId',
        params: { recipeId: rootRecipe.id },
        search: {},
      })
    } else {
      await navigate({ to: '/' })
    }
  }

  const handlePromoteHero = async (photoId: string) => {
    if (!activeRecipe) return
    await promotePhotoToHeroFn({ data: { recipeId: activeRecipe.id, photoId } })
    router.clearCache()
    await reloadFamily()
  }

  if (!activeRecipe || !rootRecipe) {
    return (
      <div className="recipe-paper rounded-3xl p-10 text-center">
        <h1 className="font-display text-2xl font-semibold text-espresso">
          Recipe not found
        </h1>
        <p className="mt-2 text-sm text-espresso-muted">
          It may have been moved to Trash.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Link
            to="/"
            className="rounded-xl bg-espresso px-4 py-2 text-sm font-semibold text-paper hover:bg-rust"
          >
            Back Home
          </Link>
          <Link
            to="/trash"
            className="rounded-xl border border-border-warm bg-paper px-4 py-2 text-sm font-semibold text-espresso hover:bg-cream-deep"
          >
            View Trash
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Recipes
        </Link>
      </div>

      {/* Remix Tab Strip (shown whenever this recipe has 1+ remixes) */}
      {remixes.length > 0 && (
        <div
          className="mb-4 flex flex-wrap items-center gap-1.5 rounded-2xl border border-border-warm bg-cream/75 p-1.5"
          role="tablist"
          aria-label="Recipe versions and remixes"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isViewingRemix}
            onClick={() => selectVersion(rootRecipe.id)}
            className={cn(
              'inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition',
              !isViewingRemix
                ? 'bg-espresso text-paper shadow-xs'
                : 'text-espresso-soft hover:bg-paper/80 hover:text-espresso',
            )}
          >
            Original
          </button>

          {remixes.map((r) => {
            const active = activeRecipe.id === r.id
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectVersion(r.id)}
                className={cn(
                  'inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition',
                  active
                    ? 'bg-plum text-paper shadow-xs'
                    : 'text-espresso-soft hover:bg-paper/80 hover:text-plum',
                )}
              >
                <GitFork className="h-3.5 w-3.5" />
                <span>{r.remixLabel}</span>
              </button>
            )
          })}

          <Link
            to="/recipes/$recipeId/remix"
            params={{ recipeId: rootRecipe.id }}
            search={isViewingRemix ? { from: activeRecipe.id } : {}}
            preload={false}
            className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-dashed border-border-warm bg-paper/70 px-3 py-1.5 text-xs font-semibold text-espresso-soft transition hover:border-plum/50 hover:text-plum"
          >
            <Plus className="h-3.5 w-3.5" />
            Remix
          </Link>
        </div>
      )}

      <RecipeCardView
        key={activeRecipe.id}
        recipe={activeRecipe}
        fallbackHeroPhoto={isViewingRemix ? fallbackHeroPhoto : null}
        remixBanner={remixBanner}
        altitudeFt={settings.defaultAltitudeFt}
        defaultHighAltitudeOn={settings.altitudeDefaultOn}
        onCookingStateChange={handleCookingStateChange}
        onPromoteToHero={handlePromoteHero}
        headerActions={
          <>
            <Link
              to="/recipes/$recipeId/remix"
              params={{ recipeId: rootRecipe.id }}
              search={isViewingRemix ? { from: activeRecipe.id } : {}}
              preload={false}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-plum/45 hover:bg-plum-soft/60"
            >
              <GitFork className="h-3.5 w-3.5 text-plum" />
              Remix
            </Link>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-sage hover:bg-sage-soft/60"
            >
              <Share2 className="h-3.5 w-3.5 text-sage" />
              {activeRecipe.shareToken ? 'Shared' : 'Share'}
            </button>
            <Link
              to="/recipes/$recipeId/edit"
              params={{ recipeId: activeRecipe.id }}
              preload={false}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-rust/50 hover:bg-butter-soft/50"
            >
              <Edit3 className="h-3.5 w-3.5 text-rust" />
              Edit
            </Link>
            <Link
              to="/recipes/$recipeId/history"
              params={{ recipeId: activeRecipe.id }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso-soft transition hover:bg-cream-deep hover:text-espresso"
              title="Revision History"
            >
              <History className="h-3.5 w-3.5" />
              History
            </Link>
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-border-warm bg-paper px-2.5 py-1.5 text-espresso-muted transition hover:border-rust/40 hover:bg-rust-soft hover:text-rust"
              title="Move to Trash"
              aria-label="Move recipe to trash"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        }
      />

      <CommentsSection
        recipeId={activeRecipe.id}
        rootRecipeId={rootRecipe.id}
        activeRemixLabel={
          isViewingRemix ? activeRecipe.remixLabel || `${activeRecipe.createdBy}'s Remix` : null
        }
        hasRemixes={remixes.length > 0}
        heroPhotoId={activeRecipe.heroPhotoId}
        comments={sharedComments}
        onSelectRecipeVersion={selectVersion}
        onUpdated={reloadFamily}
      />

      <ShareModal
        open={shareOpen}
        recipeId={activeRecipe.id}
        recipeTitle={
          isViewingRemix && activeRecipe.remixLabel
            ? `${activeRecipe.title} (${activeRecipe.remixLabel})`
            : activeRecipe.title
        }
        shareToken={activeRecipe.shareToken}
        onClose={() => setShareOpen(false)}
        onTokenChange={(token) =>
          setBundle((prev) => {
            if (!prev) return prev
            const updatedActive = { ...prev.activeRecipe, shareToken: token }
            const updatedRoot =
              prev.rootRecipe.id === prev.activeRecipe.id ? updatedActive : prev.rootRecipe
            return { ...prev, rootRecipe: updatedRoot, activeRecipe: updatedActive }
          })
        }
      />
    </div>
  )
}
