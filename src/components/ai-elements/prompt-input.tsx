import React from 'react'
import { Loader2, Send, Square } from 'lucide-react'
import { cn } from '@/lib/utils'

export function PromptInput({
  value,
  onChange,
  onSubmit,
  onStop,
  status,
  placeholder,
  headerSlot,
  className,
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
  onStop?: () => void
  status: 'ready' | 'submitted' | 'streaming' | 'error'
  placeholder?: string
  headerSlot?: React.ReactNode
  className?: string
}) {
  const isBusy = status === 'submitted' || status === 'streaming'

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isBusy) return
    const trimmed = value.trim()
    if (!trimmed) return
    onSubmit(trimmed)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'border-t border-border-warm bg-cream/65 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      {headerSlot}
      <div className="flex items-end gap-2">
        <textarea
          rows={2}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (!isBusy && value.trim()) {
                onSubmit(value.trim())
              }
            }
          }}
          placeholder={placeholder}
          className="max-h-28 min-w-0 flex-1 resize-none rounded-xl border border-border-warm bg-paper px-3 py-2 text-sm text-espresso placeholder:text-espresso-muted/70 focus:border-rust focus:outline-none"
        />
        {isBusy && onStop ? (
          <button
            type="button"
            onClick={onStop}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-espresso text-cream transition hover:bg-rust"
            aria-label="Stop response"
            title="Stop response"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={isBusy || !value.trim()}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-rust text-paper transition hover:bg-rust-dark disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Send message"
          >
            {isBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </form>
  )
}
