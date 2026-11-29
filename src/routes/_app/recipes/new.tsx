import React from 'react'
import { Link, createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { RecipeEditor } from '@/components/RecipeEditor'
import {
  createRecipeFn,
  getSettingsPageDataFn,
  listTagsFn,
} from '@/server/fns'
import type { RecipeInput } from '@/lib/types'

export const Route = createFileRoute('/_app/recipes/new')({
  loader: async () => {
    const [tags, settingsData] = await Promise.all([
      listTagsFn(),
      getSettingsPageDataFn(),
    ])
    return { tags, settings: settingsData.settings }
  },
  component: NewRecipePage,
})

function NewRecipePage() {
  const { tags, settings } = Route.useLoaderData()
  const navigate = useNavigate()
  const router = useRouter()

  const handleCreate = async (
    input: RecipeInput,
    pendingPhotos: Array<{ file: File; setAsHero: boolean }>,
  ) => {
    const created = await createRecipeFn({ data: input })

    // Upload any queued photos right after creating the recipe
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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-espresso-muted hover:text-rust"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Recipes
          </Link>
          <h1 className="mt-1 font-display text-3xl font-semibold text-espresso">
            New Recipe
          </h1>
        </div>
      </div>

      <RecipeEditor
        mode="create"
        existingTags={tags}
        altitudeFt={settings.defaultAltitudeFt}
        onSubmit={handleCreate}
        onCancel={() => navigate({ to: '/' })}
      />
    </div>
  )
}
