import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChefHat,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { useAppContext } from './AppContext'
import {
  clearChatHistory,
  getChatScopeKey,
  loadChatHistory,
  saveChatHistory,
  type StoredChatMessage,
} from '@/lib/chat-storage'
import { formatMultiplier } from '@/lib/scaling'
import { cn } from '@/lib/utils'

const RECIPE_QUICK_PROMPTS = [
  'What are good substitutions if I’m missing an ingredient?',
  'Check this recipe for high-altitude adjustments',
  'Can I swap the pan size or bake time for this batch?',
  'Can I prep this ahead of time?',
]

const DRINK_QUICK_PROMPTS = [
  'What spirit or liqueur swaps work well here?',
  'How do I make a non-alcoholic mocktail version?',
  'How should I batch this for a pitcher or party?',
  'How can I adjust the sweetness or tartness?',
]

const HOME_QUICK_PROMPTS = [
  'What can I make with sour cream and corn?',
  'Suggest a cocktail or drink from our book',
  'Which recipes work well for a holiday crowd?',
]

function formatMeasureModeShort(mode: string): string {
  if (mode === 'grams') return 'g'
  if (mode === 'ounces') return 'oz'
  if (mode === 'ml') return 'mL'
  if (mode === 'spoons') return 'tbsp/tsp'
  return 'Vol'
}

function formatMeasureModeLabel(mode: string, isDrink: boolean): string {
  if (mode === 'grams') return 'Weight (g)'
  if (mode === 'ounces') return 'Weight (oz)'
  if (mode === 'ml') return 'Metric (mL)'
  if (mode === 'spoons') return 'Spoons (tbsp/tsp)'
  return isDrink ? 'fl oz' : 'Volume'
}

export function AskChefDrawer() {
  const { livePageContext, chatOpen, setChatOpen, aiConfigured } = useAppContext()
  const [messages, setMessages] = useState<StoredChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const lastSignatureRef = useRef<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const scopeKey = useMemo(() => {
    if (livePageContext?.kind === 'recipe') {
      return getChatScopeKey({ kind: 'recipe', recipeId: livePageContext.recipeId })
    }
    return getChatScopeKey({ kind: 'home' })
  }, [livePageContext])

  // Load page-segmented history whenever route scope changes
  useEffect(() => {
    const loaded = loadChatHistory(scopeKey)
    setMessages(loaded)
    setError(null)
    lastSignatureRef.current = null
  }, [scopeKey])

  // Detect live recipe context changes (multiplier / unit mode / high altitude) mid-thread
  useEffect(() => {
    if (!livePageContext || livePageContext.kind !== 'recipe') return
    const isDrink = livePageContext.recipeType === 'drink'
    const unitLabel = formatMeasureModeLabel(livePageContext.measureMode, isDrink)
    const parts = [`${formatMultiplier(livePageContext.multiplier)} Batch`, unitLabel]
    if (!isDrink) {
      parts.push(
        livePageContext.highAltitude
          ? `High Altitude (${livePageContext.altitudeFt.toLocaleString()} ft)`
          : 'Standard',
      )
    }
    const sig = parts.join(' · ')

    if (lastSignatureRef.current === null) {
      lastSignatureRef.current = sig
      return
    }

    if (lastSignatureRef.current !== sig) {
      lastSignatureRef.current = sig
      setMessages((prev) => {
        if (prev.length === 0) return prev
        const marker: StoredChatMessage = {
          id: `ctx-${Date.now()}`,
          role: 'context-marker',
          content: `Context updated: ${sig}`,
          createdAt: new Date().toISOString(),
        }
        const next = [...prev, marker].slice(-40)
        saveChatHistory(scopeKey, next)
        return next
      })
    }
  }, [livePageContext, scopeKey])

  useEffect(() => {
    if (chatOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, chatOpen, streaming])

  const handleClear = () => {
    abortRef.current?.abort()
    clearChatHistory(scopeKey)
    setMessages([])
    setError(null)
    setStreaming(false)
  }

  const sendMessage = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || streaming) return

    const contextToSend = livePageContext ?? {
      kind: 'home' as const,
      altitudeFt: 5300,
      recipes: [],
    }

    const userMsg: StoredChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    }

    const assistantId = `a-${Date.now() + 1}`
    const assistantPlaceholder: StoredChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    }

    const nextHistory = [...messages, userMsg, assistantPlaceholder].slice(-40)
    setMessages(nextHistory)
    saveChatHistory(scopeKey, nextHistory)
    setInput('')
    setError(null)
    setStreaming(true)

    const apiMessages = [...messages, userMsg]
      .filter((m): m is StoredChatMessage & { role: 'user' | 'assistant' } =>
        m.role === 'user' || m.role === 'assistant',
      )
      .map((m) => ({ role: m.role, content: m.content }))

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          pageContext: contextToSend,
        }),
        signal: controller.signal,
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || `Request failed (${res.status})`)
      }

      if (!res.body) {
        throw new Error('No response stream received')
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let accumulated = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        accumulated += decoder.decode(value, { stream: true })
        setMessages((prev) => {
          const updated = prev.map((m) =>
            m.id === assistantId ? { ...m, content: accumulated } : m,
          )
          saveChatHistory(scopeKey, updated)
          return updated
        })
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      const msg = err instanceof Error ? err.message : 'Something went wrong'
      setError(msg)
      // Remove empty placeholder on error
      setMessages((prev) => {
        const cleaned = prev.filter((m) => !(m.id === assistantId && !m.content))
        saveChatHistory(scopeKey, cleaned)
        return cleaned
      })
    } finally {
      setStreaming(false)
      abortRef.current = null
    }
  }

  const isDrinkContext =
    livePageContext?.kind === 'recipe' && livePageContext.recipeType === 'drink'

  const quickPrompts =
    livePageContext?.kind === 'recipe'
      ? isDrinkContext
        ? DRINK_QUICK_PROMPTS
        : RECIPE_QUICK_PROMPTS
      : HOME_QUICK_PROMPTS

  const contextSummary =
    livePageContext?.kind === 'recipe'
      ? `${livePageContext.title} · ${formatMultiplier(livePageContext.multiplier)} · ${formatMeasureModeShort(
          livePageContext.measureMode,
        )}${
          !isDrinkContext && livePageContext.highAltitude
            ? ` · ${livePageContext.altitudeFt.toLocaleString()} ft`
            : ''
        }`
      : `Recipe Library (${livePageContext?.recipes.length ?? 0} indexed)`

  return (
    <>
      {/* Floating Ask Chef Trigger */}
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-espresso px-4 py-3 text-sm font-semibold text-cream shadow-lg ring-2 ring-butter/60 transition hover:-translate-y-0.5 hover:bg-rust active:translate-y-0"
          aria-label="Open Ask Chef AI assistant"
        >
          <ChefHat className="h-5 w-5 text-butter" />
          <span>Ask Chef</span>
        </button>
      )}

      {/* Backdrop on mobile */}
      {chatOpen && (
        <div
          className="fixed inset-0 z-40 bg-espresso/35 backdrop-blur-[1px] md:bg-transparent md:backdrop-blur-none"
          onClick={() => setChatOpen(false)}
        />
      )}

      {/* Drawer (Desktop side panel / Mobile bottom sheet) */}
      <aside
        aria-label="Ask Chef AI Kitchen Assistant"
        className={cn(
          'fixed z-50 flex flex-col border-border-warm bg-paper shadow-2xl transition-transform duration-300 ease-out',
          'inset-x-0 bottom-0 h-[82dvh] rounded-t-3xl border-t',
          'md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:w-[420px] md:rounded-none md:border-l md:border-t-0',
          chatOpen
            ? 'translate-y-0 md:translate-x-0'
            : 'pointer-events-none translate-y-full md:translate-x-full md:translate-y-0',
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border-warm bg-cream/85 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-espresso text-butter">
              <ChefHat className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-base font-semibold text-espresso">
                Ask Chef
              </div>
              <div className="truncate text-[11px] font-medium text-espresso-muted">
                {contextSummary}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                title="New Chat / Clear thread"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-espresso-soft hover:bg-cream-deep hover:text-espresso"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="rounded-lg p-1.5 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
              aria-label="Close Ask Chef"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="thin-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {!aiConfigured && (
            <div className="rounded-xl border border-butter bg-butter-soft/80 p-3 text-xs leading-relaxed text-espresso-soft">
              <strong className="font-semibold text-espresso">AI key not set yet:</strong> Add{' '}
              <code className="rounded bg-paper px-1 py-0.5 font-mono text-[11px]">
                OPENROUTER_API_KEY
              </code>{' '}
              in your server environment to enable live Ask Chef responses.
            </div>
          )}

          {messages.length === 0 ? (
            <div className="space-y-4 py-4">
              <div className="rounded-2xl border border-border-warm bg-cream/60 p-4 text-sm leading-relaxed text-espresso-soft">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-espresso">
                  <Sparkles className="h-4 w-4 text-rust" />
                  Live kitchen context active
                </div>
                {livePageContext?.kind === 'recipe' ? (
                  isDrinkContext ? (
                    <p>
                      I can see <strong>{livePageContext.title}</strong> with your current batch
                      size, unit toggle, variations, and notes. Ask about spirit swaps, mocktails,
                      or batching for a crowd!
                    </p>
                  ) : (
                    <p>
                      I can see <strong>{livePageContext.title}</strong> with your current batch
                      size, unit toggle, altitude setting, and family notes. Ask about swaps,
                      timing, or troubleshooting!
                    </p>
                  )
                ) : (
                  <p>
                    I can see all food &amp; drink recipes in your family book. Ask what you can
                    make with ingredients on hand, or for pairing ideas!
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                  Quick prompts
                </div>
                <div className="flex flex-wrap gap-2">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="rounded-xl border border-border-warm bg-paper px-3 py-2 text-left text-xs font-medium text-espresso-soft transition hover:border-rust/50 hover:bg-butter-soft/50 hover:text-espresso"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'context-marker') {
                return (
                  <div key={msg.id} className="flex justify-center py-1">
                    <span className="rounded-full border border-alpine/25 bg-alpine-soft px-3 py-1 text-[11px] font-medium text-alpine">
                      {msg.content}
                    </span>
                  </div>
                )
              }

              const isUser = msg.role === 'user'
              return (
                <div
                  key={msg.id}
                  className={cn('flex', isUser ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={cn(
                      'max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                      isUser
                        ? 'rounded-br-sm bg-espresso text-cream'
                        : 'rounded-bl-sm border border-border-warm bg-cream/70 text-espresso',
                    )}
                  >
                    {msg.content || (
                      <span className="inline-flex items-center gap-1.5 text-xs text-espresso-muted">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Thinking…
                      </span>
                    )}
                  </div>
                </div>
              )
            })
          )}

          {error && (
            <div className="rounded-xl border border-rust/30 bg-rust-soft px-3.5 py-2.5 text-xs text-rust">
              {error}
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            sendMessage(input)
          }}
          className="border-t border-border-warm bg-cream/65 p-3"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  sendMessage(input)
                }
              }}
              placeholder={
                isDrinkContext
                  ? 'Ask about spirit swaps, mocktails, ice, or batching…'
                  : 'Ask about swaps, timing, altitude, or pan sizes…'
              }
              className="max-h-28 flex-1 resize-none rounded-xl border border-border-warm bg-paper px-3 py-2 text-sm text-espresso placeholder:text-espresso-muted/70 focus:border-rust focus:outline-none"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rust text-paper transition hover:bg-rust-dark disabled:opacity-40"
              aria-label="Send message"
            >
              {streaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>
        </form>
      </aside>
    </>
  )
}
