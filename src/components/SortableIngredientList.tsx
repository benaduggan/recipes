import React, { useEffect, useId, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  GripVertical,
  Heading2,
  Mountain,
  Plus,
  Scale,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import {
  createEmptyIngredientItem,
  createEmptySectionItem,
  type IngredientListItem,
  type IngredientRowItem,
  type SectionRowItem,
} from '@/lib/editor-lists'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

interface AutoWidthInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  minWidthClass?: string
  wrapperClassName?: string
}

const AutoWidthInput = React.forwardRef<HTMLInputElement, AutoWidthInputProps>(
  ({ value, placeholder, className, minWidthClass = 'min-w-[2ch]', wrapperClassName, ...props }, ref) => {
    const displayValue = String(value ?? '')
    const mirrorText = displayValue || placeholder || ' '
    return (
      <span
        className={cn(
          'inline-grid max-w-full grid-cols-[minmax(0,1fr)] items-center overflow-hidden',
          minWidthClass,
          wrapperClassName,
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'invisible col-start-1 row-start-1 truncate whitespace-pre px-1 py-0.5',
            className,
          )}
        >
          {mirrorText}
        </span>
        <input
          ref={ref}
          value={value}
          placeholder={placeholder}
          className={cn(
            'col-start-1 row-start-1 w-full min-w-0 rounded-md bg-transparent px-1 py-0.5 transition focus:bg-paper focus:outline-none focus:ring-1 focus:ring-rust/45',
            className,
          )}
          {...props}
        />
      </span>
    )
  },
)
AutoWidthInput.displayName = 'AutoWidthInput'

interface SortableIngredientListProps {
  items: IngredientListItem[]
  isDrink: boolean
  onChange: React.Dispatch<React.SetStateAction<IngredientListItem[]>>
}

export function SortableIngredientList({
  items,
  isDrink,
  onChange,
}: SortableIngredientListProps) {
  const dndId = useId()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [focusLocalId, setFocusLocalId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    if (!over || active.id === over.id) return

    onChange((prev) => {
      const oldIndex = prev.findIndex((i) => i.localId === active.id)
      const newIndex = prev.findIndex((i) => i.localId === over.id)
      if (oldIndex < 0 || newIndex < 0) return prev
      return arrayMove(prev, oldIndex, newIndex)
    })
  }

  const updateItem = (localId: string, updater: (item: IngredientListItem) => IngredientListItem) => {
    onChange((prev) => prev.map((item) => (item.localId === localId ? updater(item) : item)))
  }

  const removeItem = (localId: string) => {
    onChange((prev) => {
      const next = prev.filter((item) => item.localId !== localId)
      const hasIngredient = next.some((item) => item.kind === 'ingredient')
      return hasIngredient ? next : [...next, createEmptyIngredientItem()]
    })
  }

  const addIngredient = () => {
    const fresh = createEmptyIngredientItem()
    onChange((prev) => [...prev, fresh])
    setFocusLocalId(fresh.localId)
  }

  const addSection = () => {
    const fresh = createEmptySectionItem('')
    onChange((prev) => [...prev, fresh])
    setFocusLocalId(fresh.localId)
  }

  const activeItem = activeId ? items.find((i) => i.localId === activeId) ?? null : null

  return (
    <div>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <SortableContext
          items={items.map((i) => i.localId)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="space-y-1">
            {items.map((item, idx) =>
              item.kind === 'section' ? (
                <SortableSectionRow
                  key={item.localId}
                  item={item}
                  isDrink={isDrink}
                  autoFocus={focusLocalId === item.localId}
                  onFocused={() => setFocusLocalId(null)}
                  onChangeTitle={(title) =>
                    updateItem(item.localId, (curr) =>
                      curr.kind === 'section' ? { ...curr, title } : curr,
                    )
                  }
                  onRemove={() => removeItem(item.localId)}
                />
              ) : (
                <SortableIngredientRow
                  key={item.localId}
                  item={item}
                  isDrink={isDrink}
                  isLast={idx === items.length - 1}
                  autoFocus={focusLocalId === item.localId}
                  onFocused={() => setFocusLocalId(null)}
                  onUpdate={(patch) =>
                    updateItem(item.localId, (curr) =>
                      curr.kind === 'ingredient' ? { ...curr, ...patch } : curr,
                    )
                  }
                  onRemove={() => removeItem(item.localId)}
                  onAddNext={addIngredient}
                />
              ),
            )}
          </ul>
        </SortableContext>

        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {activeItem ? (
            <div className="recipe-paper rounded-xl border-rust/40 bg-paper/95 px-3 py-2.5 shadow-xl ring-1 ring-rust/20 backdrop-blur-xs">
              {activeItem.kind === 'section' ? (
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 text-rust" />
                  <span className="font-display text-sm font-semibold uppercase tracking-wider text-rust">
                    {activeItem.title || 'Untitled section'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 text-[15px]">
                  <GripVertical className="h-4 w-4 text-rust" />
                  <span className="h-5 w-5 shrink-0 rounded-md border border-espresso-muted/40 bg-paper" />
                  <span className="truncate">
                    {(activeItem.quantity || activeItem.unit) && (
                      <strong className="mr-1.5 font-semibold text-espresso">
                        {[
                          activeItem.quantity && activeItem.quantityMax
                            ? `${activeItem.quantity}–${activeItem.quantityMax}`
                            : activeItem.quantity,
                          activeItem.unit,
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      </strong>
                    )}
                    <span className="text-espresso">{activeItem.name || 'New ingredient'}</span>
                    {activeItem.note && (
                      <span className="text-espresso-muted">, {activeItem.note}</span>
                    )}
                  </span>
                </div>
              )}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={addIngredient}
          className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border-warm bg-cream/45 px-3.5 py-2 text-xs font-semibold text-espresso-soft transition hover:border-rust hover:bg-butter-soft/40 hover:text-espresso"
        >
          <Plus className="h-3.5 w-3.5 text-rust" />
          Add Ingredient
        </button>
        <button
          type="button"
          onClick={addSection}
          className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border-warm bg-cream/30 px-3.5 py-2 text-xs font-semibold text-espresso-muted transition hover:border-rust/60 hover:text-rust"
        >
          <Heading2 className="h-3.5 w-3.5" />
          Add Section
        </button>
      </div>
    </div>
  )
}

interface SortableSectionRowProps {
  item: SectionRowItem
  isDrink: boolean
  autoFocus: boolean
  onFocused: () => void
  onChangeTitle: (title: string) => void
  onRemove: () => void
}

function SortableSectionRow({
  item,
  isDrink,
  autoFocus,
  onFocused,
  onChangeTitle,
  onRemove,
}: SortableSectionRowProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.localId,
  })

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus()
      onFocused()
    }
  }, [autoFocus, onFocused])

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        'group flex items-center gap-1.5 pb-1 pt-3 first:pt-1',
        isDragging && 'opacity-30',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag section header"
        className="flex h-6 w-6 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-espresso-muted/50 transition hover:bg-cream-deep hover:text-espresso active:cursor-grabbing group-hover:text-espresso-muted"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>

      <input
        ref={inputRef}
        type="text"
        value={item.title}
        onChange={(e) => onChangeTitle(e.target.value)}
        placeholder={isDrink ? 'Section (e.g. Optional & Garnish)' : 'Section (e.g. For the Sauce)'}
        aria-label="Ingredient section header"
        className="min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-0.5 font-display text-sm font-semibold uppercase tracking-wider text-rust placeholder:font-sans placeholder:text-xs placeholder:font-medium placeholder:normal-case placeholder:tracking-normal placeholder:text-espresso-muted/60 focus:bg-paper focus:outline-none focus:ring-1 focus:ring-rust/40"
      />

      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove section header"
        className="rounded-lg p-1 text-espresso-muted/60 opacity-70 transition hover:bg-rust-soft hover:text-rust group-hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </li>
  )
}

interface SortableIngredientRowProps {
  item: IngredientRowItem
  isDrink: boolean
  isLast: boolean
  autoFocus: boolean
  onFocused: () => void
  onUpdate: (patch: Partial<IngredientRowItem>) => void
  onRemove: () => void
  onAddNext: () => void
}

function SortableIngredientRow({
  item,
  isDrink,
  isLast,
  autoFocus,
  onFocused,
  onUpdate,
  onRemove,
  onAddNext,
}: SortableIngredientRowProps) {
  const qtyRef = useRef<HTMLInputElement>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.localId,
  })

  useEffect(() => {
    if (autoFocus && qtyRef.current) {
      qtyRef.current.focus()
      onFocused()
    }
  }, [autoFocus, onFocused])

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const hasExtras = Boolean(
    item.weightGrams.trim() ||
      item.quantityMax.trim() ||
      item.badge.trim() ||
      (!isDrink && item.altitudeNote.trim()),
  )

  const handleEnterKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && isLast && item.name.trim()) {
      e.preventDefault()
      onAddNext()
    }
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        'group rounded-xl border border-transparent px-1.5 py-2 transition',
        'hover:border-border-warm/80 hover:bg-cream/65',
        'focus-within:border-rust/35 focus-within:bg-cream/85',
        isDragging && 'opacity-30',
      )}
    >
      <div className="flex items-start gap-1.5">
        {/* Handle-only drag trigger so text selection inside inputs works normally */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Drag ingredient to reorder"
          className="mt-0.5 flex h-6 w-6 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-espresso-muted/45 transition hover:bg-cream-deep hover:text-espresso active:cursor-grabbing group-hover:text-espresso-muted"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        {/* Visual checkbox cue matching RecipeCardView (hidden on narrow mobile to maximize input width) */}
        <span
          aria-hidden="true"
          className="mt-1 hidden h-5 w-5 shrink-0 items-center justify-center rounded-md border border-espresso-muted/35 bg-paper sm:flex"
        />

        {/* Card-like WYSIWYG inline fields */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-0.5 gap-y-1 text-[15px] leading-snug">
            {/* Qty */}
            <AutoWidthInput
              ref={qtyRef}
              type="text"
              inputMode="decimal"
              value={item.quantity}
              onChange={(e) => onUpdate({ quantity: e.target.value })}
              onKeyDown={handleEnterKey}
              placeholder="Qty"
              aria-label="Quantity"
              minWidthClass="min-w-[3.2ch]"
              className={cn(
                'font-semibold text-espresso placeholder:font-normal placeholder:text-espresso-muted/45',
                !item.quantity && 'bg-cream/60 group-hover:bg-paper/80',
              )}
            />

            {/* Optional Max Qty inline if set */}
            {item.quantityMax && (
              <>
                <span className="font-semibold text-espresso-muted">–</span>
                <AutoWidthInput
                  type="text"
                  inputMode="decimal"
                  value={item.quantityMax}
                  onChange={(e) => onUpdate({ quantityMax: e.target.value })}
                  onKeyDown={handleEnterKey}
                  placeholder="Max"
                  aria-label="Maximum quantity"
                  minWidthClass="min-w-[2.5ch]"
                  className="font-semibold text-espresso placeholder:font-normal placeholder:text-espresso-muted/45"
                />
              </>
            )}

            {/* Unit */}
            <AutoWidthInput
              type="text"
              value={item.unit}
              onChange={(e) => onUpdate({ unit: e.target.value })}
              onKeyDown={handleEnterKey}
              placeholder={isDrink ? 'fl oz' : 'unit'}
              aria-label="Unit"
              minWidthClass="min-w-[4ch]"
              className={cn(
                'font-semibold text-espresso placeholder:font-normal placeholder:text-espresso-muted/40',
                !item.unit &&
                  'opacity-65 hover:opacity-100 focus:opacity-100 group-hover:bg-paper/70',
              )}
            />

            {/* Ingredient Name */}
            <AutoWidthInput
              type="text"
              value={item.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              onKeyDown={handleEnterKey}
              placeholder="ingredient name *"
              aria-label="Ingredient name"
              minWidthClass="min-w-[14ch]"
              wrapperClassName="ml-0.5"
              className={cn(
                'text-espresso placeholder:text-espresso-muted/55',
                !item.name && 'bg-cream/60 group-hover:bg-paper/80',
              )}
            />

            {/* Prep Note (comma-prefixed, matching RecipeCardView) */}
            <span
              className={cn(
                'inline-flex max-w-full items-baseline text-espresso-muted transition',
                !item.note &&
                  'opacity-50 hover:opacity-100 focus-within:opacity-100 group-hover:opacity-85',
              )}
            >
              <span aria-hidden="true" className="select-none">
                ,
              </span>
              <AutoWidthInput
                type="text"
                value={item.note}
                onChange={(e) => onUpdate({ note: e.target.value })}
                onKeyDown={handleEnterKey}
                placeholder={isDrink ? 'prep or spirit note' : 'prep note (melted, diced)'}
                aria-label="Preparation note"
                minWidthClass="min-w-[9ch]"
                className="text-espresso-muted placeholder:text-espresso-muted/45"
              />
            </span>

            {/* Inline live pills matching RecipeCardView (click to open details popover) */}
            {item.weightGrams.trim() && (
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                title="Edit weight & details"
                className="ml-1.5 inline-flex items-center gap-0.5 rounded-full border border-border-warm bg-paper px-2 py-0.5 align-middle text-[11px] font-medium text-rust-dark transition hover:border-rust/50"
              >
                <Scale className="h-2.5 w-2.5" />
                {item.weightIsEstimated ? '~' : ''}
                {item.weightGrams} g
              </button>
            )}

            {item.badge.trim() && (
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                title="Edit badge & details"
                className="ml-1.5 inline-block rounded-full bg-butter-soft px-2 py-0.5 align-middle text-[11px] font-medium text-espresso-soft transition hover:bg-butter/40"
              >
                {item.badge}
              </button>
            )}
          </div>

          {/* Inline high-altitude pill matching RecipeCardView */}
          {!isDrink && item.altitudeNote.trim() && (
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              title="Edit high-altitude adjustment"
              className="mt-1 inline-flex max-w-full items-center gap-1 rounded-lg bg-alpine-soft px-2 py-0.5 text-left text-xs font-medium break-words text-alpine transition hover:bg-alpine/15"
            >
              <Mountain className="h-3 w-3 shrink-0" />
              <span className="min-w-0 break-words">{item.altitudeNote}</span>
            </button>
          )}
        </div>

        {/* Right-side quiet controls: Details Popover + Delete */}
        <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
          <Popover open={detailsOpen} onOpenChange={setDetailsOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="Weight, badge & extra details"
                aria-label="Edit ingredient details"
                className={cn(
                  'rounded-lg p-1.5 transition',
                  hasExtras || detailsOpen
                    ? 'bg-butter-soft/80 text-rust hover:bg-butter-soft'
                    : 'text-espresso-muted/55 opacity-75 hover:bg-cream-deep hover:text-espresso group-hover:opacity-100',
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-semibold text-espresso">
                  Ingredient Details
                </span>
                <button
                  type="button"
                  onClick={() => setDetailsOpen(false)}
                  aria-label="Close details"
                  className="rounded-md p-1 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                    Weight (g)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 56"
                      value={item.weightGrams}
                      onChange={(e) =>
                        onUpdate({ weightGrams: e.target.value, weightIsEstimated: false })
                      }
                      className="no-spinner w-full rounded-lg border border-border-warm bg-cream/40 py-1.5 pl-2.5 pr-6 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-espresso-muted">
                      g
                    </span>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                    Max Qty (range)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 2"
                    value={item.quantityMax}
                    onChange={(e) => onUpdate({ quantityMax: e.target.value })}
                    className="w-full rounded-lg border border-border-warm bg-cream/40 px-2.5 py-1.5 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                  Badge (optional)
                </label>
                <input
                  type="text"
                  placeholder={isDrink ? 'e.g. Optional' : 'e.g. Vegetarian variant'}
                  value={item.badge}
                  onChange={(e) => onUpdate({ badge: e.target.value })}
                  className="w-full rounded-lg border border-border-warm bg-cream/40 px-2.5 py-1.5 text-sm text-espresso focus:border-rust focus:bg-paper focus:outline-none"
                />
              </div>

              {!isDrink && (
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-alpine">
                    <Mountain className="h-3 w-3" />
                    High-altitude adjustment
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Add 1 tbsp extra flour"
                    value={item.altitudeNote}
                    onChange={(e) => onUpdate({ altitudeNote: e.target.value })}
                    className="w-full rounded-lg border border-alpine/30 bg-alpine-soft/40 px-2.5 py-1.5 text-sm text-espresso focus:border-alpine focus:bg-paper focus:outline-none"
                  />
                </div>
              )}
            </PopoverContent>
          </Popover>

          <button
            type="button"
            onClick={onRemove}
            className="rounded-lg p-1.5 text-espresso-muted/55 opacity-75 transition hover:bg-rust-soft hover:text-rust group-hover:opacity-100"
            aria-label="Remove ingredient"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </li>
  )
}
