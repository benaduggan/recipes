import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { streamKitchenAssistant } from '@/server/ai'
import type { LivePageContext } from '@/lib/types'

const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(40),
  pageContext: z.custom<LivePageContext>(
    (val) =>
      val !== null &&
      typeof val === 'object' &&
      ('kind' in val && (val.kind === 'recipe' || val.kind === 'home')),
  ),
})

export const Route = createFileRoute('/api/ai/chat')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json()
          const parsed = ChatRequestSchema.safeParse(body)
          if (!parsed.success) {
            return Response.json(
              { error: 'Invalid chat request', details: parsed.error.flatten() },
              { status: 400 },
            )
          }

          const result = streamKitchenAssistant({
            messages: parsed.data.messages,
            pageContext: parsed.data.pageContext,
          })

          return result.toTextStreamResponse({
            headers: {
              'Cache-Control': 'no-cache, no-transform',
            },
          })
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unable to reach AI assistant'
          const status = message.includes('OPENROUTER_API_KEY') ? 503 : 500
          return Response.json({ error: message }, { status })
        }
      },
    },
  },
})
