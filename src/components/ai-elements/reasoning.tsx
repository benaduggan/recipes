import React, { useEffect, useRef, useState } from 'react'
import { Brain, ChevronDown } from 'lucide-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

export function Reasoning({
  isStreaming = false,
  text,
  className,
}: {
  isStreaming?: boolean
  text: string
  className?: string
}) {
  const [open, setOpen] = useState(isStreaming)
  const [durationSec, setDurationSec] = useState<number | null>(null)
  const startTimeRef = useRef<number | null>(isStreaming ? Date.now() : null)
  const userToggledRef = useRef(false)

  useEffect(() => {
    if (isStreaming) {
      if (startTimeRef.current === null) {
        startTimeRef.current = Date.now()
      }
      if (!userToggledRef.current) {
        setOpen(true)
      }
    } else if (startTimeRef.current !== null) {
      const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000))
      setDurationSec(elapsed)
      startTimeRef.current = null
      if (!userToggledRef.current) {
        const timer = setTimeout(() => setOpen(false), 600)
        return () => clearTimeout(timer)
      }
    }
  }, [isStreaming])

  const handleOpenChange = (next: boolean) => {
    userToggledRef.current = true
    setOpen(next)
  }

  if (!text.trim() && !isStreaming) return null

  return (
    <Collapsible
      open={open}
      onOpenChange={handleOpenChange}
      className={cn(
        'w-full max-w-[90%] rounded-xl border border-border-warm/80 bg-cream-deep/40 text-xs text-espresso-muted',
        className,
      )}
    >
      <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-1.5 px-3 py-2 text-left font-medium transition hover:text-espresso">
        <Brain
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-alpine',
            isStreaming && 'animate-pulse',
          )}
        />
        <span className={cn(isStreaming && 'animate-pulse text-espresso-soft')}>
          {isStreaming
            ? 'Thinking…'
            : durationSec !== null
              ? `Thought for ${durationSec}s`
              : 'Reasoning'}
        </span>
        <ChevronDown
          className={cn(
            'ml-auto h-3.5 w-3.5 shrink-0 transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="thin-scroll max-h-48 overflow-y-auto border-t border-border-warm/60 px-3 py-2 font-sans text-[12px] leading-relaxed whitespace-pre-wrap text-espresso-soft/90">
          {text}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
