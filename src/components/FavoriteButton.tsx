import { Heart } from 'lucide-react'
import { useAppContext } from './AppContext'
import { cn } from '@/lib/utils'

export function FavoriteButton({ recipeId, showLabel = false }: {
  recipeId: string
  showLabel?: boolean
}) {
  const { userProfile, favoritesReady, favoritePending, setFavorite } = useAppContext()
  const favorite = favoritesReady && userProfile.favoriteRecipeIds.includes(recipeId)
  const label = favorite ? 'Remove from favorites' : 'Add to favorites'

  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={favorite}
      disabled={!favoritesReady || favoritePending}
      onClick={async () => {
        try {
          await setFavorite(recipeId, !favorite)
        } catch {
          window.alert('Could not update favorites. Please try again.')
        }
      }}
      className={cn(
        'relative z-20 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-warm bg-paper px-3 py-1.5 text-xs font-semibold transition hover:border-rust hover:bg-rust-soft disabled:opacity-50',
        favorite ? 'text-rust' : 'text-espresso-muted',
      )}
    >
      <Heart className={cn('h-4 w-4', favorite && 'fill-current')} />
      {showLabel && (favorite ? 'Favorited' : 'Favorite')}
    </button>
  )
}
