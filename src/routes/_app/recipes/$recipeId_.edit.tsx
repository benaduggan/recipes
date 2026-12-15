import React, { useMemo } from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { RecipeEditor, type RecipeEditorInitialData } from '@/components/RecipeEditor'
import { getChefEditDraftKey } from '@/lib/chat-storage'
import { getRecipeFn, listTagsFn, updateRecipeFn } from '@/server/fns'
import type { RecipeInput } from '@/lib/types'

const EditSearchSchema = z.object({
  draft: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_app/recipes/$recipeId_/edit')({
  staleTime: 0,
  gcTime: 0,
  preloadStaleTime: 0,
  preloadGcTime: 0,
  validateSearch: (search) => EditSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ draft: search.draft }),
  loader: async ({ params }) => {
    const [{ recipe, settings }, tags] = await Promise.all([
      getRecipeFn({ data: { id: params.recipeId } }),
      listTagsFn(),
    ])
    return { recipe, settings, tags }
  },
  component: EditRecipePage,
})

function EditRecipePage() {
  const { recipe, settings, tags } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const router = useRouter()

  const chefDraftInitialData = useMemo<RecipeEditorInitialData | undefined>(() => {
    if (!recipe || search.draft !== 'chef-edit' || typeof window === 'undefined') {
      return undefined
    }
    try {
      const raw = window.sessionStorage.getItem(getChefEditDraftKey(recipe.id))
      if (!raw) return undefined
      return JSON.parse(raw) as RecipeEditorInitialData
    } catch {
      return undefined
    }
  }, [recipe, search.draft])

  if (!recipe) {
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

  const backParams = { recipeId: recipe.parentRecipeId ?? recipe.id }
  const backSearch = recipe.parentRecipeId ? { remix: recipe.id } : {}

  const handleUpdate = async (input: RecipeInput) => {
    await updateRecipeFn({ data: { id: recipe.id, input } })
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(getChefEditDraftKey(recipe.id))
      } catch {
        // ignore
      }
    }
    router.clearCache()
    await navigate({ to: '/recipes/$recipeId', params: backParams, search: backSearch })
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/recipes/$recipeId"
          params={backParams}
          search={backSearch}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {recipe.remixLabel ? `${recipe.title} (${recipe.remixLabel})` : recipe.title}
        </Link>
        <h1 className="mt-1 font-display text-3xl font-semibold text-espresso">
          {recipe.parentRecipeId ? 'Edit Remix' : 'Edit Recipe'}
        </h1>
        <p className="text-xs text-espresso-muted">
          A full snapshot of the previous version is automatically saved to History before updating.
        </p>
      </div>

      <RecipeEditor
        key={`${recipe.id}:${recipe.updatedAt}:${search.draft ?? 'base'}`}
        mode="edit"
        existingRecipe={recipe}
        initialData={chefDraftInitialData}
        initialDirty={Boolean(chefDraftInitialData)}
        existingTags={tags}
        altitudeFt={settings.defaultAltitudeFt}
        onSubmit={handleUpdate}
        onPhotosChanged={() => router.clearCache()}
        onCancel={() =>
          navigate({ to: '/recipes/$recipeId', params: backParams, search: backSearch })
        }
      />
    </div>
  )
}
