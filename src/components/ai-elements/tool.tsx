import React, { useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Loader2,
  MessageSquarePlus,
  Scale,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

export type ToolCallState =
  | 'input-streaming'
  | 'input-available'
  | 'approval-requested'
  | 'approval-responded'
  | 'output-available'
  | 'output-error'
  | 'output-denied'

const TOOL_META: Record<
  string,
  { label: string; runningLabel: string; icon: React.ComponentType<{ className?: string }> }
> = {
  search_recipes: {
    label: 'Searched recipe book',
    runningLabel: 'Searching recipe book…',
    icon: Search,
  },
  get_recipe: {
    label: 'Read recipe',
    runningLabel: 'Reading recipe…',
    icon: BookOpen,
  },
  convert_measurement: {
    label: 'Converted measurement',
    runningLabel: 'Converting measurement…',
    icon: Scale,
  },
  check_allergens_and_swaps: {
    label: 'Checked allergens & swaps',
    runningLabel: 'Checking allergens & swaps…',
    icon: ShieldAlert,
  },
  submit_feedback: {
    label: 'Logged feedback',
    runningLabel: 'Logging feedback…',
    icon: MessageSquarePlus,
  },
}

function getToolSummaryLine(toolName: string, input: unknown, output: unknown): string | null {
  const inp = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const out = (output && typeof output === 'object' ? output : {}) as Record<string, unknown>

  if (toolName === 'search_recipes') {
    const query = typeof inp.query === 'string' && inp.query ? `"${inp.query}"` : null
    const type = typeof inp.recipeType === 'string' ? inp.recipeType : null
    const tags = Array.isArray(inp.tags) && inp.tags.length > 0 ? inp.tags.join(', ') : null
    const excluded =
      Array.isArray(inp.excludeAllergens) && inp.excludeAllergens.length > 0
        ? `no ${inp.excludeAllergens.join(', ')}`
        : null
    const filter = [query, type, tags ? `#${tags}` : null, excluded].filter(Boolean).join(' · ')
    if (typeof out.totalMatches === 'number') {
      return `${out.totalMatches} match${out.totalMatches === 1 ? '' : 'es'}${filter ? ` for ${filter}` : ''}`
    }
    return filter || null
  }

  if (toolName === 'get_recipe') {
    if (typeof out.title === 'string') {
      return out.remixLabel ? `${out.title} (${String(out.remixLabel)})` : out.title
    }
    return typeof inp.recipeId === 'string' ? inp.recipeId : null
  }

  if (toolName === 'convert_measurement') {
    if (typeof out.input === 'string') {
      const cross = Array.isArray(out.crossUnitEquivalents)
        ? (out.crossUnitEquivalents[0] as { formatted?: string } | undefined)?.formatted
        : null
      const best = typeof out.bestKitchenFit === 'string' ? out.bestKitchenFit : null
      const temp = out.temperature as { fahrenheit?: number; celsius?: number } | undefined
      if (temp?.fahrenheit != null && temp?.celsius != null) {
        return `${temp.fahrenheit}°F = ${temp.celsius}°C`
      }
      const target = cross || best
      return target ? `${out.input} → ${target}` : out.input
    }
    return null
  }

  if (toolName === 'submit_feedback') {
    if (typeof out.summary === 'string') return out.summary
    if (typeof inp.summary === 'string') return inp.summary
    return null
  }

  if (toolName === 'check_allergens_and_swaps') {
    if (Array.isArray(out.guides) && out.guides.length > 0) {
      return out.guides
        .map((g) => (g && typeof g === 'object' ? (g as { label?: string }).label : null))
        .filter(Boolean)
        .join(', ')
    }
    if (Array.isArray(inp.allergens) && inp.allergens.length > 0) {
      return inp.allergens.join(', ')
    }
    return null
  }

  return null
}

export function ToolCallCard({
  toolName,
  state,
  input,
  output,
  errorText,
  onNavigate,
  className,
}: {
  toolName: string
  state: ToolCallState
  input?: unknown
  output?: unknown
  errorText?: string
  onNavigate?: (href: string) => void
  className?: string
}) {
  const isRunning = state === 'input-streaming' || state === 'input-available'
  const isError = state === 'output-error' || state === 'output-denied'
  const isDone = state === 'output-available'

  const [open, setOpen] = useState(
    toolName === 'submit_feedback' && isDone,
  )

  const meta = TOOL_META[toolName] ?? {
    label: toolName.replace(/_/g, ' '),
    runningLabel: `Running ${toolName.replace(/_/g, ' ')}…`,
    icon: Wrench,
  }
  const Icon = meta.icon
  const summaryLine = getToolSummaryLine(toolName, input, output)

  const outObj = (output && typeof output === 'object' ? output : null) as Record<
    string,
    unknown
  > | null

  const searchResults =
    toolName === 'search_recipes' && isDone && Array.isArray(outObj?.recipes)
      ? (outObj.recipes as Array<{
          id: string
          url: string
          title: string
          recipeType: string
          remixCount?: number
        }>)
      : null

  const feedbackSaved =
    toolName === 'submit_feedback' && isDone && outObj?.ok === true
      ? {
          category: String(outObj.category ?? 'feature'),
          summary: String(outObj.summary ?? ''),
          submittedBy: String(outObj.submittedBy ?? ''),
        }
      : null

  const conversionOut =
    toolName === 'convert_measurement' && isDone && outObj
      ? (outObj as {
          input?: string
          equivalents?: Array<{ label: string; formatted: string }>
          crossUnitEquivalents?: Array<{ label: string; formatted: string }>
          densityUsed?: { ingredient: string; gramsPerCup: number } | null
        })
      : null

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn(
        'w-full max-w-[90%] overflow-hidden rounded-xl border bg-paper text-xs shadow-2xs',
        isError
          ? 'border-rust/40 bg-rust-soft/40'
          : feedbackSaved
            ? 'border-sage/35 bg-sage-soft/40'
            : 'border-border-warm',
        className,
      )}
    >
      <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left transition hover:bg-cream/60">
        <span
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md',
            isError
              ? 'bg-rust-soft text-rust'
              : feedbackSaved
                ? 'bg-sage-soft text-sage'
                : 'bg-cream-deep text-espresso-soft',
          )}
        >
          {isRunning ? (
            <Loader2 className="h-3 w-3 animate-spin text-rust" />
          ) : isError ? (
            <AlertCircle className="h-3 w-3" />
          ) : (
            <Icon className="h-3 w-3" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-espresso">
              {isRunning ? meta.runningLabel : meta.label}
            </span>
            {isDone && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-sage-soft px-1.5 py-0.25 text-[10px] font-semibold text-sage">
                <Check className="h-2.5 w-2.5" />
                Done
              </span>
            )}
            {isError && (
              <span className="inline-flex items-center rounded-full bg-rust-soft px-1.5 py-0.25 text-[10px] font-semibold text-rust">
                Error
              </span>
            )}
          </div>
          {summaryLine && (
            <div className="truncate text-[11px] text-espresso-muted">{summaryLine}</div>
          )}
        </div>

        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-espresso-muted transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </CollapsibleTrigger>

      {/* Inline clickable recipe chips for search_recipes even when collapsed */}
      {searchResults && searchResults.length > 0 && !open && (
        <div className="flex flex-wrap gap-1.5 border-t border-border-warm/60 bg-cream/40 px-3 py-2">
          {searchResults.slice(0, 5).map((r) => (
            <a
              key={r.id}
              href={r.url}
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault()
                  onNavigate(r.url)
                }
              }}
              className="inline-flex items-center gap-1 rounded-full border border-border-warm bg-paper px-2.5 py-0.5 text-[11px] font-medium text-espresso transition hover:border-rust/50 hover:text-rust"
            >
              <span>{r.title}</span>
            </a>
          ))}
        </div>
      )}

      <CollapsibleContent>
        <div className="space-y-2 border-t border-border-warm/70 bg-cream/35 px-3 py-2.5 text-[11px]">
          {isError && (
            <div className="text-rust">{errorText || 'Tool execution failed'}</div>
          )}

          {feedbackSaved && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sage">
                  {feedbackSaved.category.replace('-', ' ')}
                </span>
                <span className="text-espresso-muted">
                  Saved to Kitchen Settings by {feedbackSaved.submittedBy}
                </span>
              </div>
              <div className="font-medium text-espresso">{feedbackSaved.summary}</div>
            </div>
          )}

          {searchResults && (
            <div className="space-y-1">
              {searchResults.length === 0 ? (
                <div className="text-espresso-muted">No matching recipes found.</div>
              ) : (
                searchResults.map((r) => (
                  <a
                    key={r.id}
                    href={r.url}
                    onClick={(e) => {
                      if (onNavigate) {
                        e.preventDefault()
                        onNavigate(r.url)
                      }
                    }}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border-warm/80 bg-paper px-2.5 py-1.5 text-espresso transition hover:border-rust/50 hover:text-rust"
                  >
                    <span className="font-medium">{r.title}</span>
                    <span className="shrink-0 text-[10px] uppercase tracking-wide text-espresso-muted">
                      {r.recipeType}
                    </span>
                  </a>
                ))
              )}
            </div>
          )}

          {conversionOut && (
            <div className="space-y-1.5">
              {conversionOut.equivalents && conversionOut.equivalents.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {conversionOut.equivalents.map((row) => (
                    <span
                      key={row.label}
                      className="rounded-lg border border-border-warm bg-paper px-2 py-0.5 text-espresso"
                    >
                      {row.formatted}
                    </span>
                  ))}
                </div>
              )}
              {conversionOut.crossUnitEquivalents &&
                conversionOut.crossUnitEquivalents.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-espresso-muted">By density:</span>
                    {conversionOut.crossUnitEquivalents.map((row) => (
                      <span
                        key={row.label}
                        className="rounded-lg bg-butter-soft px-2 py-0.5 font-medium text-espresso"
                      >
                        {row.formatted}
                      </span>
                    ))}
                  </div>
                )}
              {conversionOut.densityUsed && (
                <div className="text-[10px] text-espresso-muted">
                  Using pantry density for {conversionOut.densityUsed.ingredient} (
                  {conversionOut.densityUsed.gramsPerCup} g/cup)
                </div>
              )}
            </div>
          )}

          {!feedbackSaved && !searchResults && !conversionOut && !isError && (
            <div className="space-y-1.5">
              {input !== undefined && (
                <div>
                  <div className="mb-0.5 font-semibold uppercase tracking-wider text-[10px] text-espresso-muted">
                    Input
                  </div>
                  <pre className="thin-scroll max-h-28 overflow-auto rounded-lg bg-paper p-2 font-mono text-[10px] text-espresso-soft">
                    {JSON.stringify(input, null, 2)}
                  </pre>
                </div>
              )}
              {isDone && output !== undefined && (
                <div>
                  <div className="mb-0.5 font-semibold uppercase tracking-wider text-[10px] text-espresso-muted">
                    Result
                  </div>
                  <pre className="thin-scroll max-h-36 overflow-auto rounded-lg bg-paper p-2 font-mono text-[10px] text-espresso-soft">
                    {JSON.stringify(output, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
