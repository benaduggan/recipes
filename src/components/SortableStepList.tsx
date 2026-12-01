import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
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
import { GripVertical, Heading2, Plus, Trash2, X } from 'lucide-react'
import {
  createEmptySectionItem,
  createEmptyStepItem,
  type SectionRowItem,
  type StepListItem,
  type StepRowItem,
} from '@/lib/editor-lists'
import { cn } from '@/lib/utils'

interface SortableStepListProps {
  items: StepListItem[]
  isDrink: boolean
  onChange: React.Dispatch<React.SetStateAction<StepListItem[]>>
}

export function SortableStepList({ items, isDrink, onChange }: SortableStepListProps) {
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

  // Compute visual 1-based step numbers skipping section header rows
  const stepNumbers = useMemo(() => {
    const map = new Map<string, number>()
    let num = 0
    for (const item of items) {
      if (item.kind === 'step') {
        num += 1
        map.set(item.localId, num)
      }
    }
    return map
  }, [items])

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

  const updateItem = (localId: string, updater: (item: StepListItem) => StepListItem) => {
    onChange((prev) => prev.map((item) => (item.localId === localId ? updater(item) : item)))
  }

  const removeItem = (localId: string) => {
    onChange((prev) => {
      const next = prev.filter((item) => item.localId !== localId)
      const hasStep = next.some((item) => item.kind === 'step')
      return hasStep ? next : [...next, createEmptyStepItem()]
    })
  }

  const addStep = () => {
    const fresh = createEmptyStepItem()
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
          <ol className="space-y-2.5">
            {items.map((item) =>
              item.kind === 'section' ? (
                <SortableStepSectionRow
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
                <SortableStepRow
                  key={item.localId}
                  item={item}
                  stepNumber={stepNumbers.get(item.localId) ?? 1}
                  autoFocus={focusLocalId === item.localId}
                  onFocused={() => setFocusLocalId(null)}
                  onChangeBody={(body) =>
                    updateItem(item.localId, (curr) =>
                      curr.kind === 'step' ? { ...curr, body } : curr,
                    )
                  }
                  onRemove={() => removeItem(item.localId)}
                />
              ),
            )}
          </ol>
        </SortableContext>

        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {activeItem ? (
            <div className="recipe-paper rounded-2xl border-rust/40 bg-paper/95 p-3.5 shadow-xl ring-1 ring-rust/20 backdrop-blur-xs">
              {activeItem.kind === 'section' ? (
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 text-rust" />
                  <span className="font-display text-sm font-semibold uppercase tracking-wider text-rust">
                    {activeItem.title || 'Untitled section'}
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <GripVertical className="mt-1 h-4 w-4 shrink-0 text-rust" />
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-espresso font-display text-sm font-semibold text-paper">
                    {stepNumbers.get(activeItem.localId) ?? '•'}
                  </span>
                  <p className="line-clamp-3 pt-0.5 text-[15px] leading-relaxed text-espresso">
                    {activeItem.body || 'Empty step'}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={addStep}
          className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border-warm bg-cream/45 px-3.5 py-2 text-xs font-semibold text-espresso-soft transition hover:border-rust hover:bg-butter-soft/40 hover:text-espresso"
        >
          <Plus className="h-3.5 w-3.5 text-rust" />
          Add Step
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

interface SortableStepSectionRowProps {
  item: SectionRowItem
  isDrink: boolean
  autoFocus: boolean
  onFocused: () => void
  onChangeTitle: (title: string) => void
  onRemove: () => void
}

function SortableStepSectionRow({
  item,
  isDrink,
  autoFocus,
  onFocused,
  onChangeTitle,
  onRemove,
}: SortableStepSectionRowProps) {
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
        'group flex items-center gap-1.5 pb-0.5 pt-2 first:pt-0',
        isDragging && 'opacity-30',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag instruction section"
        className="flex h-6 w-6 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-espresso-muted/50 transition hover:bg-cream-deep hover:text-espresso active:cursor-grabbing group-hover:text-espresso-muted"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>

      <input
        ref={inputRef}
        type="text"
        value={item.title}
        onChange={(e) => onChangeTitle(e.target.value)}
        placeholder={isDrink ? 'Section (e.g. Shake & Strain)' : 'Section (e.g. For the Sauce)'}
        aria-label="Instruction section header"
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

interface SortableStepRowProps {
  item: StepRowItem
  stepNumber: number
  autoFocus: boolean
  onFocused: () => void
  onChangeBody: (body: string) => void
  onRemove: () => void
}

function SortableStepRow({
  item,
  stepNumber,
  autoFocus,
  onFocused,
  onChangeBody,
  onRemove,
}: SortableStepRowProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.localId,
  })

  useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus()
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
        'group flex items-start gap-2.5 rounded-2xl border border-border-warm/80 bg-cream/35 p-3.5 transition',
        'hover:border-butter hover:bg-butter-soft/20',
        'focus-within:border-rust/45 focus-within:bg-paper',
        isDragging && 'opacity-30',
      )}
    >
      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag step ${stepNumber} to reorder`}
          className="flex h-7 w-6 touch-none cursor-grab items-center justify-center rounded-md text-espresso-muted/45 transition hover:bg-cream-deep hover:text-espresso active:cursor-grabbing group-hover:text-espresso-muted"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-espresso font-display text-sm font-semibold text-paper">
          {stepNumber}
        </span>
      </div>

      {/* Auto-growing borderless step text matching RecipeCardView typography */}
      <div className="grid min-w-0 flex-1 pt-0.5 text-[15px] leading-relaxed">
        <div
          aria-hidden="true"
          className="invisible col-start-1 row-start-1 whitespace-pre-wrap break-words px-1 py-0.5"
        >
          {item.body ? `${item.body}\n` : `Step ${stepNumber} instructions…`}
        </div>
        <textarea
          ref={textareaRef}
          rows={1}
          value={item.body}
          onChange={(e) => onChangeBody(e.target.value)}
          placeholder={`Step ${stepNumber} instructions…`}
          aria-label={`Step ${stepNumber}`}
          className="col-start-1 row-start-1 w-full resize-none overflow-hidden rounded-lg bg-transparent px-1 py-0.5 text-[15px] leading-relaxed text-espresso placeholder:text-espresso-muted/50 focus:outline-none"
        />
      </div>

      <button
        type="button"
        onClick={onRemove}
        className="mt-0.5 rounded-lg p-1.5 text-espresso-muted/55 opacity-75 transition hover:bg-rust-soft hover:text-rust group-hover:opacity-100"
        aria-label={`Remove step ${stepNumber}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  )
}
