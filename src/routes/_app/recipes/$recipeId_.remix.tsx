import React, { useEffect, useMemo } from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, GitFork } from 'lucide-react'
import { z } from 'zod'
import { useAppContext } from '@/components/AppContext'
import { RecipeEditor, type RecipeEditorInitialData } from '@/components/RecipeEditor'
import { formatIngredientForDisplay } from '@/lib/density'
import { createRecipeFn, getRecipeFamilyFn, listTagsFn } from '@/server/fns'
import type { AiRemixProposal, RecipeInput } from '@/lib/types'

const RemixSearchSchema = z.object({
  from: z.string().optional(),
  draft: z.string().optional(),
})

export const Route = createFileRoute('/_app/recipes/$recipeId_/remix')({
  staleTime: 0,
  gcTime: 0,
  validateSearch: (search) => RemixSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ from: search.from, draft: search.draft }),
  loader: async ({ params, deps }) => {
    const [{ bundle, settings }, tags] = await Promise.all([
      getRecipeFamilyFn({ data: { id: params.recipeId, remixId: deps.from } }),
      listTagsFn(),
    ])
    return { bundle, settings, tags }
  },
  component: RemixRecipePage,
})

export function getChefRemixDraftKey(rootRecipeId: string): string {
  return `chef:remix-draft:${rootRecipeId}`
}

function RemixRecipePage() {
  const { bundle, settings, tags } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const router = useRouter()
  const { setLivePageContext, setAiConfigured } = useAppContext()

  const rootRecipe = bundle?.rootRecipe ?? null
  const sourceRecipe = bundle?.activeRecipe ?? null
  const remixes = bundle?.remixes ?? []
  const sharedComments = bundle?.sharedComments ?? []

  useEffect(() => {
    setAiConfigured(settings.aiConfigured)
  }, [settings.aiConfigured, setAiConfigured])

  useEffect(() => {
    if (!rootRecipe || !sourceRecipe) {
      setLivePageContext(null)
      return
    }
    const sourceIsRemix = sourceRecipe.id !== rootRecipe.id
    setLivePageContext({
      kind: 'recipe',
      recipeId: sourceRecipe.id,
      rootRecipeId: rootRecipe.id,
      remixLabel: sourceIsRemix
        ? sourceRecipe.remixLabel || `${sourceRecipe.createdBy}'s Remix`
        : null,
      remixNote: sourceIsRemix ? sourceRecipe.remixNote : null,
      recipeType: sourceRecipe.recipeType,
      title: sourceRecipe.title,
      description: sourceRecipe.description,
      notes: sourceRecipe.notes,
      tags: sourceRecipe.tags.map((t) => t.name),
      remixes: remixes.map((r) => ({
        id: r.id,
        remixLabel: r.remixLabel,
        remixNote: r.remixNote,
      })),
      baseServings: sourceRecipe.servings,
      servingsUnit: sourceRecipe.servingsUnit,
      multiplier: 1,
      measureMode: 'volume',
      highAltitude: false,
      altitudeFt: settings.defaultAltitudeFt,
      ovenTempF: sourceRecipe.ovenTempF,
      altitudeTempF: sourceRecipe.altitudeTempF,
      prepTimeMin: sourceRecipe.prepTimeMin,
      cookTimeMin: sourceRecipe.cookTimeMin,
      panSize: sourceRecipe.panSize,
      scalingNotes: sourceRecipe.scalingNotes,
      altitudeCookTimeNote: sourceRecipe.altitudeCookTimeNote,
      altitudeNotes: sourceRecipe.altitudeNotes,
      ingredients: sourceRecipe.ingredients.map((ing) => {
        const fmt = formatIngredientForDisplay(ing, 1, 'volume', {
          recipeType: sourceRecipe.recipeType,
        })
        return {
          display: [fmt.amountText, fmt.nameText].filter(Boolean).join(' '),
          name: ing.name,
          note: ing.note,
          altitudeNote: ing.altitudeNote,
          sectionHeader: ing.sectionHeader,
        }
      }),
      steps: sourceRecipe.steps.map((s, idx) => ({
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
  }, [rootRecipe, sourceRecipe, remixes, sharedComments, settings.defaultAltitudeFt, setLivePageContext])

  const initialData = useMemo<RecipeEditorInitialData | null>(() => {
    if (!rootRecipe || !sourceRecipe) return null

    // If launched from Ask Chef's "Review in Editor", load the chef-proposed remix draft
    if (search.draft === 'chef' && typeof window !== 'undefined') {
      try {
        const raw = window.sessionStorage.getItem(getChefRemixDraftKey(rootRecipe.id))
        if (raw) {
          const proposal = JSON.parse(raw) as AiRemixProposal
          return {
            parentRecipeId: rootRecipe.id,
            remixLabel: proposal.remixLabel,
            remixNote: proposal.remixNote,
            recipeType: sourceRecipe.recipeType,
            title: proposal.title || sourceRecipe.title,
            description: proposal.description ?? sourceRecipe.description,
            notes: proposal.notes ?? sourceRecipe.notes,
            servings: proposal.servings || sourceRecipe.servings,
            servingsUnit: proposal.servingsUnit || sourceRecipe.servingsUnit,
            prepTimeMin: proposal.prepTimeMin,
            cookTimeMin: proposal.cookTimeMin,
            ovenTempF: proposal.ovenTempF,
            panSize: proposal.panSize,
            scalingNotes: proposal.scalingNotes,
            altitudeEnabled: sourceRecipe.altitudeEnabled,
            altitudeTempF: sourceRecipe.altitudeTempF,
            altitudeCookTimeNote: sourceRecipe.altitudeCookTimeNote,
            altitudeNotes: sourceRecipe.altitudeNotes,
            sourceUrl: sourceRecipe.sourceUrl,
            tags: proposal.tags.length > 0 ? proposal.tags : sourceRecipe.tags.map((t) => t.name),
            ingredients: proposal.ingredients.map((i) => ({
              ...i,
              weightIsEstimated: i.weightGrams != null,
            })),
            steps: proposal.steps,
          }
        }
      } catch {
        // fall through to standard copy
      }
    }

    return {
      parentRecipeId: rootRecipe.id,
      remixLabel: '',
      remixNote: '',
      recipeType: sourceRecipe.recipeType,
      title: sourceRecipe.title,
      description: sourceRecipe.description,
      notes: sourceRecipe.notes,
      servings: sourceRecipe.servings,
      servingsUnit: sourceRecipe.servingsUnit,
      prepTimeMin: sourceRecipe.prepTimeMin,
      cookTimeMin: sourceRecipe.cookTimeMin,
      ovenTempF: sourceRecipe.ovenTempF,
      panSize: sourceRecipe.panSize,
      scalingNotes: sourceRecipe.scalingNotes,
      altitudeEnabled: sourceRecipe.altitudeEnabled,
      altitudeTempF: sourceRecipe.altitudeTempF,
      altitudeCookTimeNote: sourceRecipe.altitudeCookTimeNote,
      altitudeNotes: sourceRecipe.altitudeNotes,
      sourceUrl: sourceRecipe.sourceUrl,
      tags: sourceRecipe.tags.map((t) => t.name),
      ingredients: sourceRecipe.ingredients.map((i) => ({
        sectionHeader: i.sectionHeader,
        quantity: i.quantity,
        quantityMax: i.quantityMax,
        unit: i.unit,
        weightGrams: i.weightGrams,
        weightIsEstimated: i.weightIsEstimated,
        name: i.name,
        note: i.note,
        badge: i.badge,
        altitudeNote: i.altitudeNote,
      })),
      steps: sourceRecipe.steps.map((s) => ({
        sectionHeader: s.sectionHeader,
        body: s.body,
      })),
    }
  }, [rootRecipe, sourceRecipe, search.draft])

  if (!rootRecipe || !sourceRecipe || !initialData) {
    return (
      <div className="recipe-paper rounded-3xl p-8 text-center">
        <h1 className="font-display text-2xl font-semibold text-espresso">Recipe not found</h1>
        <Link
          to="/"
          className="mt-4 inline-block rounded-xl bg-espresso px-4 py-2 text-sm font-semibold text-paper"
        >
          Back to Recipes
        </Link>
      </div>
    )
  }

  const handleCreateRemix = async (
    input: RecipeInput,
    pendingPhotos: Array<{ file: File; setAsHero: boolean }>,
  ) => {
    const created = await createRecipeFn({
      data: {
        ...input,
        parentRecipeId: rootRecipe.id,
      },
    })

    for (const item of pendingPhotos) {
      const fd = new FormData()
      fd.append('file', item.file)
      fd.append('recipeId', created.id)
      fd.append('uploadedBy', input.authorName)
      fd.append('setAsHero', String(item.setAsHero))
      await fetch('/api/uploads', { method: 'POST', body: fd })
    }

    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(getChefRemixDraftKey(rootRecipe.id))
      } catch {
        // ignore
      }
    }

    router.clearCache()
    await navigate({
      to: '/recipes/$recipeId',
      params: { recipeId: rootRecipe.id },
      search: { remix: created.id },
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/recipes/$recipeId"
          params={{ recipeId: rootRecipe.id }}
          search={sourceRecipe.id !== rootRecipe.id ? { remix: sourceRecipe.id } : {}}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {rootRecipe.title}
        </Link>
        <div className="mt-1 flex items-center gap-2">
          <GitFork className="h-6 w-6 text-plum" />
          <h1 className="font-display text-3xl font-semibold text-espresso">
            Remix {rootRecipe.title}
          </h1>
        </div>
        <p className="mt-1 text-sm text-espresso-soft">
          Create your own tab on this recipe with your tips, brand swaps, or technique twists. If
          you don&rsquo;t upload a photo, it&rsquo;ll inherit the original&rsquo;s cover photo.
        </p>
      </div>

      <RecipeEditor
        key={`${rootRecipe.id}:${sourceRecipe.id}:${search.draft ?? 'copy'}`}
        mode="create"
        initialData={initialData}
        existingTags={tags}
        altitudeFt={settings.defaultAltitudeFt}
        onSubmit={handleCreateRemix}
        onCancel={() =>
          navigate({
            to: '/recipes/$recipeId',
            params: { recipeId: rootRecipe.id },
            search: sourceRecipe.id !== rootRecipe.id ? { remix: sourceRecipe.id } : {},
          })
        }
      />
    </div>
  )
}
