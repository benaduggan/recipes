import React, { useMemo } from 'react'
import { ShoppingBasket } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  useHoverPopover,
} from '@/components/ui/popover'
import { formatIngredientForDisplay } from '@/lib/density'
import type { Ingredient, RecipeType } from '@/lib/types'
import { cn } from '@/lib/utils'

interface IngredientsPeekPopoverProps {
  recipeTitle: string
  recipeType: RecipeType
  yieldLabel: string
  ingredients: Ingredient[]
}

export function IngredientsPeekPopover({
  recipeTitle,
  recipeType,
  yieldLabel,
  ingredients,
}: IngredientsPeekPopoverProps) {
  const { open, rootProps, triggerProps, contentProps } = useHoverPopover()

  const formattedIngredients = useMemo(() => {
    if (!open) return []
    return ingredients.map((ing) => ({
      ing,
      fmt: formatIngredientForDisplay(ing, 1, 'volume', { recipeType }),
    }))
  }, [ingredients, recipeType, open])

  if (ingredients.length === 0) return null

  const count = ingredients.length
  const ariaLabel = `Peek at ${count} ${count === 1 ? 'ingredient' : 'ingredients'} for ${recipeTitle}`

  return (
    <Popover {...rootProps}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          {...triggerProps}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-rust/40',
            open
              ? 'border-rust/40 bg-rust-soft text-rust'
              : 'border-border-warm/80 bg-cream/70 text-espresso-soft hover:border-rust/40 hover:bg-rust-soft hover:text-rust',
          )}
        >
          <ShoppingBasket className="h-3.5 w-3.5" />
          <span>{count}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={12}
        {...contentProps}
        className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden p-0"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-border-warm/80 bg-cream/65 px-4 py-2.5">
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-espresso">
            <ShoppingBasket className="h-3.5 w-3.5 text-rust" />
            <span>Ingredients</span>
          </div>
          <span className="text-[11px] font-medium text-espresso-muted">
            {count} {count === 1 ? 'item' : 'items'} · {yieldLabel}
          </span>
        </div>

        <ul className="thin-scroll max-h-72 space-y-1.5 overflow-y-auto px-4 py-3">
          {formattedIngredients.map(({ ing, fmt }, idx) => {
            const prevSection = idx > 0 ? formattedIngredients[idx - 1].ing.sectionHeader : null
            const showSection = ing.sectionHeader && ing.sectionHeader !== prevSection

            return (
              <React.Fragment key={ing.id}>
                {showSection && (
                  <li className="pb-0.5 pt-2 first:pt-0">
                    <div className="font-display text-[11px] font-semibold uppercase tracking-wider text-rust">
                      {ing.sectionHeader}
                    </div>
                  </li>
                )}
                <li className="flex items-start gap-2 text-[13px] leading-snug">
                  <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-rust/55" />
                  <span className="min-w-0 flex-1">
                    {fmt.amountText && (
                      <strong className="mr-1 font-semibold text-espresso">
                        {fmt.amountText}
                      </strong>
                    )}
                    <span className="text-espresso">{fmt.nameText}</span>
                    {fmt.noteText && (
                      <span className="text-espresso-muted">, {fmt.noteText}</span>
                    )}
                    {ing.badge && (
                      <span className="ml-1.5 inline-block rounded-full bg-butter-soft px-1.5 py-0.5 align-middle text-[10px] font-medium text-espresso-soft">
                        {ing.badge}
                      </span>
                    )}
                  </span>
                </li>
              </React.Fragment>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
