import * as React from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { cn } from '@/lib/utils'

const Popover = PopoverPrimitive.Root
const PopoverTrigger = PopoverPrimitive.Trigger

const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'end', sideOffset = 6, collisionPadding = 12, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        'recipe-paper z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border-warm bg-paper p-4 text-espresso shadow-xl outline-none',
        'data-[state=open]:animate-in data-[state=closed]:animate-out',
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
))
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export function useHoverPopover(options?: { openDelayMs?: number; closeDelayMs?: number }) {
  const openDelayMs = options?.openDelayMs ?? 120
  const closeDelayMs = options?.closeDelayMs ?? 160
  const [open, setOpen] = React.useState(false)
  const openTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const openedByHoverRef = React.useRef(false)

  const clearTimers = React.useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  React.useEffect(() => clearTimers, [clearTimers])

  const onPointerEnterTrigger = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    clearTimers()
    if (!open) {
      openTimerRef.current = setTimeout(() => {
        openedByHoverRef.current = true
        setOpen(true)
      }, openDelayMs)
    }
  }

  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    clearTimers()
    if (openedByHoverRef.current) {
      closeTimerRef.current = setTimeout(() => {
        setOpen(false)
      }, closeDelayMs)
    }
  }

  const onPointerEnterContent = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    clearTimers()
  }

  const onTriggerClick = (e: React.MouseEvent) => {
    clearTimers()
    if (open && openedByHoverRef.current) {
      // Pin a hover-opened popover instead of toggling it closed immediately
      e.preventDefault()
      openedByHoverRef.current = false
    }
  }

  const onOpenChange = (nextOpen: boolean) => {
    clearTimers()
    openedByHoverRef.current = false
    setOpen(nextOpen)
  }

  const onOpenAutoFocus = (e: Event) => {
    if (openedByHoverRef.current) e.preventDefault()
  }

  const onCloseAutoFocus = (e: Event) => {
    if (openedByHoverRef.current) {
      e.preventDefault()
      openedByHoverRef.current = false
    }
  }

  return {
    open,
    rootProps: { open, onOpenChange },
    triggerProps: {
      onPointerEnter: onPointerEnterTrigger,
      onPointerLeave,
      onClick: onTriggerClick,
    },
    contentProps: {
      onPointerEnter: onPointerEnterContent,
      onPointerLeave,
      onOpenAutoFocus,
      onCloseAutoFocus,
    },
  }
}

export { Popover, PopoverTrigger, PopoverContent }
