import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import {
  DefaultChatTransport,
  getToolName,
  isReasoningUIPart,
  isTextUIPart,
  isToolUIPart,
  type UIMessage,
} from 'ai'
import {
  Check,
  ChefHat,
  Edit3,
  GitFork,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react'
import { useAppContext } from './AppContext'
import { Conversation } from './ai-elements/conversation'
import { Message, MessageContent, MessageResponse } from './ai-elements/message'
import { PromptInput } from './ai-elements/prompt-input'
import { Reasoning } from './ai-elements/reasoning'
import { ToolCallCard, type ToolCallState } from './ai-elements/tool'
import {
  clearChatThread,
  getChatScopeKey,
  getChefRemixDraftKey,
  loadChatThread,
  saveChatThread,
  type SavedRemixActionState,
} from '@/lib/chat-storage'
import { AiRemixProposalSchema, type AiRemixProposal, type RecipeType } from '@/lib/types'
import { formatMultiplier } from '@/lib/scaling'
import { cn } from '@/lib/utils'
import { createRecipeFn } from '@/server/fns'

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
  'Suggest a cocktail or drink from our book',
  'Which recipes work well for a holiday crowd?',
  'Convert 1.5 cups of brown sugar to grams',
  'I’d like to request a recipe or app feature',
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

function getMessagePlainText(msg: UIMessage): string {
  return msg.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join('')
}

function formatChatError(err: Error | undefined): string | null {
  if (!err) return null
  const raw = err.message || 'Something went wrong'
  try {
    const parsed = JSON.parse(raw) as { error?: string }
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim()
    }
  } catch {
    // not JSON
  }
  return raw
}

export function SueDrawer() {
  const {
    livePageContext,
    authorName,
    chatOpen,
    setChatOpen,
    aiConfigured,
    ensureAuthorName,
  } = useAppContext()
  const navigate = useNavigate()
  const router = useRouter()
  const location = useLocation()

  const [input, setInput] = useState('')
  const [remixStates, setRemixStates] = useState<Record<string, SavedRemixActionState>>({})
  const [savingProposalId, setSavingProposalId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const livePageContextRef = useRef(livePageContext)
  livePageContextRef.current = livePageContext
  const authorNameRef = useRef(authorName)
  authorNameRef.current = authorName
  const pathnameRef = useRef(location.href || location.pathname)
  pathnameRef.current = location.href || location.pathname

  const scopeKey = useMemo(() => {
    if (livePageContext?.kind === 'recipe') {
      return getChatScopeKey({ kind: 'recipe', recipeId: livePageContext.recipeId })
    }
    return getChatScopeKey({ kind: 'home' })
  }, [livePageContext])

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/ai/chat',
        body: () => ({
          pageContext: livePageContextRef.current,
          authorName: authorNameRef.current || undefined,
          currentPath: pathnameRef.current,
        }),
      }),
    [],
  )

  const { messages, setMessages, sendMessage, status, stop, error, clearError } = useChat({
    id: scopeKey,
    transport,
  })

  const [loadedScope, setLoadedScope] = useState<string | null>(null)
  const lastSignatureRef = useRef<string | null>(null)

  // Load page-segmented thread whenever scope changes.
  // Keeping loadedScope in React state ensures the persistence effect only fires
  // on the next render *after* the loaded messages/remixStates have committed.
  useEffect(() => {
    const loaded = loadChatThread(scopeKey)
    setMessages(loaded.messages)
    setRemixStates(loaded.remixStates)
    setActionError(null)
    clearError()
    lastSignatureRef.current = null
    setLoadedScope(scopeKey)
  }, [scopeKey, setMessages, clearError])

  // Persist thread changes back to localStorage
  useEffect(() => {
    if (loadedScope !== scopeKey) return
    saveChatThread(scopeKey, { messages, remixStates })
  }, [loadedScope, scopeKey, messages, remixStates])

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
        const marker: UIMessage = {
          id: `ctx-${Date.now()}`,
          role: 'system',
          parts: [{ type: 'text', text: `Context updated: ${sig}` }],
        }
        return [...prev, marker].slice(-40)
      })
    }
  }, [livePageContext, setMessages])

  const isBusy = status === 'submitted' || status === 'streaming'

  const handleSend = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || isBusy) return
      setInput('')
      setActionError(null)
      clearError()
      void sendMessage({ text: trimmed })
    },
    [isBusy, clearError, sendMessage],
  )

  const handleClear = () => {
    stop()
    clearChatThread(scopeKey)
    setMessages([])
    setRemixStates({})
    setActionError(null)
    clearError()
  }

  const handleInternalNavigate = useCallback(
    (href: string) => {
      setChatOpen(false)
      void router.navigate({ href })
    },
    [router, setChatOpen],
  )

  const handleApproveAndSaveRemix = async (
    toolCallId: string,
    proposal: AiRemixProposal,
    rootRecipeId: string,
    recipeType: RecipeType,
  ) => {
    const name = await ensureAuthorName('Sign your name so everyone knows who created this remix')
    if (!name) return

    const clampInt = (val: number | null | undefined, min: number, max: number): number | null => {
      if (val == null || !Number.isFinite(val)) return null
      const rounded = Math.round(val)
      return rounded >= min && rounded <= max ? rounded : null
    }
    const positiveOrNull = (val: number | null | undefined): number | null =>
      val != null && Number.isFinite(val) && val > 0 ? val : null

    const recipeCtx = livePageContext?.kind === 'recipe' ? livePageContext : null
    const cleanedIngredients = proposal.ingredients
      .filter((ing) => ing.name.trim().length > 0)
      .map((ing, idx) => {
        const qty = positiveOrNull(ing.quantity)
        const rawMax = positiveOrNull(ing.quantityMax)
        const wt = positiveOrNull(ing.weightGrams)
        return {
          sortOrder: idx,
          sectionHeader: ing.sectionHeader?.trim() || null,
          quantity: qty,
          quantityMax: qty != null && rawMax != null && rawMax > qty ? rawMax : null,
          unit: ing.unit?.trim() || null,
          weightGrams: wt,
          weightIsEstimated: wt != null,
          name: ing.name.trim(),
          note: ing.note?.trim() || null,
          badge: ing.badge?.trim() || null,
          altitudeNote: recipeType === 'drink' ? null : ing.altitudeNote?.trim() || null,
        }
      })

    const cleanedSteps = proposal.steps
      .filter((s) => s.body.trim().length > 0)
      .map((s, idx) => ({
        sortOrder: idx,
        sectionHeader: s.sectionHeader?.trim() || null,
        body: s.body.trim(),
      }))

    const cleanedTags = Array.from(
      new Set(
        (proposal.tags.length > 0 ? proposal.tags : recipeCtx?.tags ?? [])
          .map((t) => t.trim().slice(0, 60))
          .filter(Boolean),
      ),
    )

    setSavingProposalId(toolCallId)
    setActionError(null)
    try {
      const created = await createRecipeFn({
        data: {
          parentRecipeId: rootRecipeId,
          remixLabel: proposal.remixLabel.trim().slice(0, 80),
          remixNote: proposal.remixNote.trim().slice(0, 1000),
          recipeType,
          title: (proposal.title.trim() || recipeCtx?.title || 'Untitled Recipe').slice(0, 200),
          description: proposal.description?.trim() || null,
          notes: proposal.notes?.trim()?.slice(0, 4000) || null,
          servings: Math.min(1000, Math.max(1, Math.round(proposal.servings) || 1)),
          servingsUnit:
            proposal.servingsUnit?.trim().slice(0, 60) ||
            (recipeType === 'drink' ? 'cocktail' : 'servings'),
          prepTimeMin: clampInt(proposal.prepTimeMin, 0, 10000),
          cookTimeMin: clampInt(proposal.cookTimeMin, 0, 10000),
          ovenTempF: recipeType === 'drink' ? null : clampInt(proposal.ovenTempF, 50, 1200),
          panSize: proposal.panSize?.trim().slice(0, 160) || null,
          scalingNotes: proposal.scalingNotes?.trim().slice(0, 1000) || null,
          altitudeEnabled: recipeType === 'drink' ? false : Boolean(recipeCtx?.altitudeEnabled),
          altitudeTempF: recipeType === 'drink' ? null : recipeCtx?.altitudeTempF ?? null,
          altitudeCookTimeNote:
            recipeType === 'drink' ? null : recipeCtx?.altitudeCookTimeNote ?? null,
          altitudeNotes: recipeType === 'drink' ? null : recipeCtx?.altitudeNotes ?? null,
          sourceUrl: recipeCtx?.sourceUrl ?? null,
          authorName: name,
          ingredients: cleanedIngredients,
          steps: cleanedSteps,
          tags: cleanedTags,
        },
      })

      setRemixStates((prev) => ({
        ...prev,
        [toolCallId]: { status: 'saved', savedRemixId: created.id },
      }))
      router.clearCache()
      setChatOpen(false)
      await navigate({
        to: '/recipes/$recipeId',
        params: { recipeId: rootRecipeId },
        search: { remix: created.id },
      })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save remix')
    } finally {
      setSavingProposalId(null)
    }
  }

  const handleReviewProposalInEditor = async (
    proposal: AiRemixProposal,
    rootRecipeId: string,
  ) => {
    try {
      window.sessionStorage.setItem(
        getChefRemixDraftKey(rootRecipeId),
        JSON.stringify(proposal),
      )
    } catch {
      // ignore storage errors
    }
    setChatOpen(false)
    await navigate({
      to: '/recipes/$recipeId/remix',
      params: { recipeId: rootRecipeId },
      search: { draft: 'chef' },
    })
  }

  const isDrinkContext =
    livePageContext?.kind === 'recipe' && livePageContext.recipeType === 'drink'

  const quickPrompts =
    livePageContext?.kind === 'recipe'
      ? isDrinkContext
        ? DRINK_QUICK_PROMPTS
        : RECIPE_QUICK_PROMPTS
      : HOME_QUICK_PROMPTS

  const activeRecipeDisplay =
    livePageContext?.kind === 'recipe'
      ? livePageContext.remixLabel
        ? `${livePageContext.title} (${livePageContext.remixLabel})`
        : livePageContext.title
      : null

  const contextSummary =
    livePageContext?.kind === 'recipe'
      ? `${activeRecipeDisplay} · ${formatMultiplier(livePageContext.multiplier)} · ${formatMeasureModeShort(
          livePageContext.measureMode,
        )}${
          !isDrinkContext && livePageContext.highAltitude
            ? ` · ${livePageContext.altitudeFt.toLocaleString()} ft`
            : ''
        }`
      : 'Sous-Chef · Family Recipe Book'

  const welcomeMessage =
    livePageContext?.kind === 'recipe'
      ? livePageContext.remixLabel
        ? isDrinkContext
          ? `Hi, I’m **Sue**, your sous-chef. I’ve got the **${livePageContext.remixLabel}** remix of **${livePageContext.title}** pulled up with your current batch size and units—ask me about spirit swaps, mocktail tweaks, pitcher batching, or another remix.`
          : `Hi, I’m **Sue**, your sous-chef. I’ve got the **${livePageContext.remixLabel}** remix of **${livePageContext.title}** pulled up with your current batch size, units, and altitude setting—ask me about swaps, timing, or another remix.`
        : isDrinkContext
          ? `Hi, I’m **Sue**, your sous-chef. I’ve got **${livePageContext.title}** pulled up with your current batch size and units—ask me about spirit swaps, mocktail tweaks, pitcher batching, or drafting a remix.`
          : `Hi, I’m **Sue**, your sous-chef. I’ve got **${livePageContext.title}** pulled up with your current batch size, units, and altitude setting—ask me about swaps, timing, or drafting a remix.`
      : 'Hi, I’m **Sue**, your sous-chef. I can search the family recipe book, convert measurements, help with kitchen questions, or log a recipe request or app idea for you.'

  const displayError = actionError || formatChatError(error)
  const hasAssistantReply = messages.some((m) => m.role === 'assistant')
  const scrollTrigger = useMemo(
    () =>
      `${chatOpen ? '1' : '0'}:${messages.length}:${status}:${
        messages[messages.length - 1]?.parts.length ?? 0
      }:${getMessagePlainText(messages[messages.length - 1] ?? { id: '', role: 'assistant', parts: [] }).length}`,
    [chatOpen, messages, status],
  )

  return (
    <>
      {/* Backdrop on mobile */}
      {chatOpen && (
        <div
          className="fixed inset-0 z-40 bg-espresso/35 backdrop-blur-[1px] md:bg-transparent md:backdrop-blur-none"
          onClick={() => setChatOpen(false)}
        />
      )}

      {/* Drawer (Desktop side panel / Mobile bottom sheet) */}
      <aside
        aria-label="Sue AI Sous-Chef"
        className={cn(
          'fixed z-50 flex flex-col border-border-warm bg-paper shadow-2xl transition-transform duration-300 ease-out',
          'inset-x-0 bottom-0 h-[82dvh] rounded-t-3xl border-t',
          'md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:w-[440px] md:rounded-none md:border-l md:border-t-0',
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
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-base font-semibold text-espresso">Sue</span>
                <span className="text-[11px] font-medium text-espresso-muted">Sous-Chef</span>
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
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-espresso-soft hover:bg-cream-deep hover:text-espresso"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="cursor-pointer rounded-lg p-1.5 text-espresso-muted hover:bg-cream-deep hover:text-espresso"
              aria-label="Close Sue"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <Conversation scrollTrigger={scrollTrigger}>
          {!aiConfigured && (
            <div className="rounded-xl border border-butter bg-butter-soft/80 p-3 text-xs leading-relaxed text-espresso-soft">
              <strong className="font-semibold text-espresso">AI key not set yet:</strong> Add{' '}
              <code className="rounded bg-paper px-1 py-0.5 font-mono text-[11px]">
                OPENROUTER_API_KEY
              </code>{' '}
              in your server environment to enable live Sue responses.
            </div>
          )}

          {/* Preset welcome message from Sue */}
          <Message from="assistant">
            <MessageContent from="assistant">
              <MessageResponse onInternalLinkClick={handleInternalNavigate}>
                {welcomeMessage}
              </MessageResponse>
            </MessageContent>
          </Message>

          {/* Quick prompt chips when thread is fresh */}
          {messages.length === 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                Try asking
              </div>
              <div className="flex flex-wrap gap-2">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="cursor-pointer rounded-xl border border-border-warm bg-paper px-3 py-2 text-left text-xs font-medium text-espresso-soft transition hover:border-rust/50 hover:bg-butter-soft/50 hover:text-espresso"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conversation messages */}
          {messages.map((msg, msgIndex) => {
            if (msg.role === 'system') {
              const label = getMessagePlainText(msg)
              if (!label) return null
              return (
                <div key={msg.id} className="flex justify-center py-1">
                  <span className="rounded-full border border-alpine/25 bg-alpine-soft px-3 py-1 text-[11px] font-medium text-alpine">
                    {label}
                  </span>
                </div>
              )
            }

            if (msg.role === 'user') {
              const text = getMessagePlainText(msg)
              return (
                <Message key={msg.id} from="user">
                  <MessageContent from="user">{text}</MessageContent>
                </Message>
              )
            }

            const isLastMessage = msgIndex === messages.length - 1
            const isStreamingMsg = isLastMessage && status === 'streaming'

            return (
              <Message key={msg.id} from="assistant">
                {msg.parts.map((part, partIdx) => {
                  const partKey = `${msg.id}-${partIdx}`

                  if (isReasoningUIPart(part)) {
                    return (
                      <Reasoning
                        key={partKey}
                        isStreaming={part.state === 'streaming' || (isStreamingMsg && partIdx === msg.parts.length - 1)}
                        text={part.text}
                      />
                    )
                  }

                  if (isTextUIPart(part)) {
                    if (!part.text.trim()) return null
                    return (
                      <MessageContent key={partKey} from="assistant">
                        <MessageResponse
                          isAnimating={isStreamingMsg && partIdx === msg.parts.length - 1}
                          onInternalLinkClick={handleInternalNavigate}
                        >
                          {part.text}
                        </MessageResponse>
                      </MessageContent>
                    )
                  }

                  if (isToolUIPart(part)) {
                    const toolName = getToolName(part)

                    if (toolName === 'propose_remix') {
                      const state = remixStates[part.toolCallId]
                      if (state?.status === 'dismissed') return null

                      const checked = AiRemixProposalSchema.safeParse(part.input)
                      if (!checked.success) {
                        return (
                          <div
                            key={partKey}
                            className="inline-flex items-center gap-2 rounded-xl border border-plum/30 bg-plum-soft/60 px-3 py-2 text-xs font-medium text-plum"
                          >
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Drafting recipe remix…
                          </div>
                        )
                      }

                      const proposal = checked.data
                      const rootRecipeId =
                        livePageContext?.kind === 'recipe' ? livePageContext.rootRecipeId : null
                      const recipeType: RecipeType =
                        livePageContext?.kind === 'recipe' ? livePageContext.recipeType : 'food'

                      return (
                        <div
                          key={partKey}
                          className="w-[92%] rounded-2xl border border-plum/30 bg-paper p-3.5 shadow-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-plum-soft px-2.5 py-0.5 text-[11px] font-semibold text-plum">
                              <GitFork className="h-3 w-3" />
                              Proposed Remix
                            </span>
                            <span className="text-[11px] text-espresso-muted">
                              {proposal.ingredients.length} ingredients · {proposal.steps.length}{' '}
                              steps
                            </span>
                          </div>

                          <div className="mt-2 font-display text-base font-semibold text-espresso">
                            {proposal.remixLabel}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-espresso-soft">
                            {proposal.remixNote}
                          </p>

                          {state?.status === 'saved' ? (
                            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-sage-soft px-3 py-2 text-xs font-semibold text-sage">
                              <span className="inline-flex items-center gap-1.5">
                                <Check className="h-3.5 w-3.5" />
                                Saved as Remix
                              </span>
                              {state.savedRemixId && rootRecipeId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatOpen(false)
                                    void navigate({
                                      to: '/recipes/$recipeId',
                                      params: { recipeId: rootRecipeId },
                                      search: { remix: state.savedRemixId },
                                    })
                                  }}
                                  className="cursor-pointer underline hover:text-espresso"
                                >
                                  Open
                                </button>
                              )}
                            </div>
                          ) : rootRecipeId ? (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={savingProposalId === part.toolCallId}
                                onClick={() =>
                                  handleApproveAndSaveRemix(
                                    part.toolCallId,
                                    proposal,
                                    rootRecipeId,
                                    recipeType,
                                  )
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-plum px-3 py-1.5 text-xs font-semibold text-paper transition hover:bg-plum-dark disabled:opacity-50"
                              >
                                {savingProposalId === part.toolCallId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                Approve &amp; Save
                              </button>
                              <button
                                type="button"
                                disabled={savingProposalId === part.toolCallId}
                                onClick={() =>
                                  handleReviewProposalInEditor(proposal, rootRecipeId)
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border-warm bg-cream px-3 py-1.5 text-xs font-semibold text-espresso transition hover:bg-cream-deep"
                              >
                                <Edit3 className="h-3 w-3" />
                                Review in Editor
                              </button>
                              <button
                                type="button"
                                disabled={savingProposalId === part.toolCallId}
                                onClick={() =>
                                  setRemixStates((prev) => ({
                                    ...prev,
                                    [part.toolCallId]: { status: 'dismissed' },
                                  }))
                                }
                                className="ml-auto cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-espresso-muted hover:text-espresso"
                              >
                                Dismiss
                              </button>
                            </div>
                          ) : null}
                        </div>
                      )
                    }

                    return (
                      <ToolCallCard
                        key={partKey}
                        toolName={toolName}
                        state={part.state as ToolCallState}
                        input={'input' in part ? part.input : undefined}
                        output={'output' in part ? part.output : undefined}
                        errorText={'errorText' in part ? part.errorText : undefined}
                        onNavigate={handleInternalNavigate}
                      />
                    )
                  }

                  return null
                })}
              </Message>
            )
          })}

          {status === 'submitted' && (
            <Message from="assistant">
              <MessageContent from="assistant">
                <span className="inline-flex items-center gap-1.5 text-xs text-espresso-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rust" />
                  Sue is thinking…
                </span>
              </MessageContent>
            </Message>
          )}

          {displayError && (
            <div className="rounded-xl border border-rust/30 bg-rust-soft px-3.5 py-2.5 text-xs text-rust">
              {displayError}
            </div>
          )}
        </Conversation>

        {/* Input */}
        <PromptInput
          value={input}
          onChange={setInput}
          onSubmit={handleSend}
          onStop={stop}
          status={status}
          placeholder={
            livePageContext?.kind === 'recipe'
              ? isDrinkContext
                ? 'Ask Sue about spirit swaps, mocktails, ice, or batching…'
                : 'Ask Sue about swaps, timing, altitude, or pan sizes…'
              : 'Ask Sue to search recipes, convert units, or request a recipe…'
          }
          headerSlot={
            livePageContext?.kind === 'recipe' && hasAssistantReply && !isBusy ? (
              <div className="mb-2 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    handleSend(
                      'Please draft a recipe remix incorporating the tweaks we discussed so I can review and save it.',
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-plum/30 bg-plum-soft/80 px-3 py-1 text-[11px] font-semibold text-plum transition hover:bg-plum-soft"
                >
                  <GitFork className="h-3 w-3" />
                  Draft remix from this chat
                </button>
              </div>
            ) : undefined
          }
        />
      </aside>
    </>
  )
}
