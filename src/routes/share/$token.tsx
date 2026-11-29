import React from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { getPublicShareRecipeFn } from '@/server/fns'
import { RecipeCardView } from '@/components/RecipeCardView'

/**
 * Strictly isolated, read-only public share layout:
 * - Zero navigation, no links back to Home, no search, no edit, no comments, no AI chatbot.
 * - Includes noindex/nofollow meta tags.
 * - staleTime: Infinity guarantees SSR-loaded data is never refetched via /_serverFn on client.
 */
export const Route = createFileRoute('/share/$token')({
  staleTime: Infinity,
  gcTime: Infinity,
  loader: async ({ params }) => {
    return getPublicShareRecipeFn({ data: { token: params.token } })
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.recipe
          ? `${loaderData.recipe.title} — Shared Recipe`
          : 'Shared Recipe',
      },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: PublicSharePage,
})

function PublicSharePage() {
  const { recipe, fallbackHeroPhoto, altitudeFt } = Route.useLoaderData()
  const { token } = Route.useParams()

  if (!recipe) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-cream px-4 py-12">
        <div className="recipe-paper max-w-md rounded-3xl p-8 text-center">
          <h1 className="font-display text-2xl font-semibold text-espresso">
            Recipe Link Unavailable
          </h1>
          <p className="mt-2 text-sm text-espresso-muted">
            This shared recipe link may have been revoked or is no longer available.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-cream px-3 py-5 sm:px-6 sm:py-10">
      <main className="mx-auto max-w-4xl">
        <RecipeCardView
          recipe={recipe}
          fallbackHeroPhoto={fallbackHeroPhoto}
          altitudeFt={altitudeFt}
          isPublicShare
          shareToken={token}
        />
        <footer className="mt-6 text-center text-xs text-espresso-muted">
          Shared from a private family recipe card · Read-only view
        </footer>
      </main>
    </div>
  )
}
