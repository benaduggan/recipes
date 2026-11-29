import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Conversation({
  className,
  children,
  scrollTrigger,
}: {
  className?: string
  children: React.ReactNode
  scrollTrigger?: unknown
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [atBottom, setAtBottom] = useState(true)
  const stickToBottomRef = useRef(true)

  const checkAtBottom = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const isNearBottom = distanceFromBottom < 64
    stickToBottomRef.current = isNearBottom
    setAtBottom(isNearBottom)
  }, [])

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current
    if (!el) return
    stickToBottomRef.current = true
    setAtBottom(true)
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    })
  }, [])

  useEffect(() => {
    if (stickToBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [scrollTrigger])

  return (
    <div className={cn('relative flex min-h-0 flex-1 flex-col', className)}>
      <div
        ref={scrollRef}
        onScroll={checkAtBottom}
        className="thin-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {children}
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom(true)}
          aria-label="Scroll to latest message"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-paper/95 px-3 py-1.5 text-xs font-semibold text-espresso shadow-md backdrop-blur-xs transition hover:border-rust/50 hover:text-rust"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          Latest
        </button>
      )}
    </div>
  )
}
