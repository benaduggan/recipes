import React, { useCallback, useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Edit3,
  History,
  Share2,
  Trash2,
} from 'lucide-react'
import {
  getRecipeFn,
  promotePhotoToHeroFn,
  softDeleteRecipeFn,
} from '@/server/fns'
import { RecipeCardView, type CookingState } from '@/components/RecipeCardView'
import { CommentsSection } from '@/components/CommentsSection'
import { ShareModal } from '@/components/ShareModal'
import { useAppContext } from '@/components/AppContext'
import { formatIngredientForDisplay } from '@/lib/density'

export const Route = createFileRoute('/_app/recipes/$recipeId')({
  loader: async ({ params }) => {
    return getRecipeFn({ data: { id: params.recipeId } })
  },
  component: RecipeDetailPage,
})

function RecipeDetailPage() {
  const { recipe: initialRecipe, settings } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const { authorName, setLivePageContext, setAiConfigured } = useAppContext()

  const [recipe, setRecipe] = useState(initialRecipe)
  const [shareOpen, setShareOpen] = useState(false)
  const [cookingState, setCookingState] = useState<CookingState>({
    multiplier: 1,
    measureMode: 'volume',
    highAltitude: false,
  })

  useEffect(() => {
    setRecipe(initialRecipe)
    setAiConfigured(settings.aiConfigured)
  }, [initialRecipe, settings.aiConfigured, setAiConfigured])

  // Sync live recipe cooking state into Ask Chef drawer context
  useEffect(() => {
    if (!recipe) {
      setLivePageContext(null)
      return
    }
    setLivePageContext({
      kind: 'recipe',
      recipeId: recipe.id,
      recipeType: recipe.recipeType,
      title: recipe.title,
      description: recipe.description,
      notes: recipe.notes,
      baseServings: recipe.servings,
      servingsUnit: recipe.servingsUnit,
      multiplier: cookingState.multiplier,
      measureMode: cookingState.measureMode,
      highAltitude: recipe.recipeType === 'drink' ? false : cookingState.highAltitude,
      altitudeFt: settings.defaultAltitudeFt,
      ovenTempF: recipe.ovenTempF,
      altitudeTempF: recipe.altitudeTempF,
      prepTimeMin: recipe.prepTimeMin,
      cookTimeMin: recipe.cookTimeMin,
      panSize: recipe.panSize,
      scalingNotes: recipe.scalingNotes,
      altitudeCookTimeNote: recipe.altitudeCookTimeNote,
      altitudeNotes: recipe.altitudeNotes,
      ingredients: recipe.ingredients.map((ing) => {
        const fmt = formatIngredientForDisplay(
          ing,
          cookingState.multiplier,
          cookingState.measureMode,
          { recipeType: recipe.recipeType },
        )
        return {
          display: [fmt.amountText, fmt.nameText].filter(Boolean).join(' '),
          name: ing.name,
          note: ing.note,
          altitudeNote: ing.altitudeNote,
          sectionHeader: ing.sectionHeader,
        }
      }),
      steps: recipe.steps.map((s, idx) => ({
        number: idx + 1,
        sectionHeader: s.sectionHeader,
        body: s.body,
      })),
      recentComments: recipe.comments.slice(-8).map((c) => ({
        authorName: c.authorName,
        body: c.body,
        createdAt: c.createdAt,
      })),
    })

    return () => setLivePageContext(null)
  }, [recipe, cookingState, settings.defaultAltitudeFt, setLivePageContext])

  const handleCookingStateChange = useCallback((state: CookingState) => {
    setCookingState(state)
  }, [])

  const reloadRecipe = async () => {
    if (!recipe) return
    const fresh = await getRecipeFn({ data: { id: recipe.id } })
    setRecipe(fresh.recipe)
  }

  const handleDelete = async () => {
    if (!recipe) return
    if (
      !window.confirm(
        `Move "${recipe.title}" to Trash? You can restore it anytime from Recently Deleted.`,
      )
    ) {
      return
    }
    await softDeleteRecipeFn({
      data: { id: recipe.id, authorName: authorName || undefined },
    })
    router.clearCache()
    await navigate({ to: '/' })
  }

  const handlePromoteHero = async (photoId: string) => {
    if (!recipe) return
    await promotePhotoToHeroFn({ data: { recipeId: recipe.id, photoId } })
    router.clearCache()
    await reloadRecipe()
  }

  if (!recipe) {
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

      <RecipeCardView
        recipe={recipe}
        altitudeFt={settings.defaultAltitudeFt}
        defaultHighAltitudeOn={settings.altitudeDefaultOn}
        onCookingStateChange={handleCookingStateChange}
        onPromoteToHero={handlePromoteHero}
        headerActions={
          <>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-sage hover:bg-sage-soft/60"
            >
              <Share2 className="h-3.5 w-3.5 text-sage" />
              {recipe.shareToken ? 'Shared' : 'Share'}
            </button>
            <Link
              to="/recipes/$recipeId/edit"
              params={{ recipeId: recipe.id }}
              preload={false}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-rust/50 hover:bg-butter-soft/50"
            >
              <Edit3 className="h-3.5 w-3.5 text-rust" />
              Edit
            </Link>
            <Link
              to="/recipes/$recipeId/history"
              params={{ recipeId: recipe.id }}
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
        recipeId={recipe.id}
        heroPhotoId={recipe.heroPhotoId}
        comments={recipe.comments}
        onUpdated={reloadRecipe}
      />

      <ShareModal
        open={shareOpen}
        recipeId={recipe.id}
        recipeTitle={recipe.title}
        shareToken={recipe.shareToken}
        onClose={() => setShareOpen(false)}
        onTokenChange={(token) =>
          setRecipe((prev) => (prev ? { ...prev, shareToken: token } : prev))
        }
      />
    </div>
  )
}
