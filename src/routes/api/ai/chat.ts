import { createFileRoute } from '@tanstack/react-router'
import { convertToModelMessages, type UIMessage } from 'ai'
import { z } from 'zod'
import {
  createKitchenAssistantTools,
  streamKitchenAssistant,
  type KitchenAssistantGlobalContext,
} from '@/server/ai'
import { resolveAuthorName, resolveUserKey } from '@/server/identity'
import { getAppSettings, getLibrarySnapshotForAi, getUserProfile } from '@/server/recipes'
import { AllergenKeySchema, type LivePageContext } from '@/lib/types'
import { normalizeAllergens } from '@/lib/allergens'

const ChatRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>((val) => val !== null && typeof val === 'object')).min(1).max(60),
  pageContext: z
    .custom<LivePageContext>(
      (val) =>
        val !== null &&
        typeof val === 'object' &&
        'kind' in val &&
        (val.kind === 'recipe' || val.kind === 'home'),
    )
    .nullable()
    .optional(),
  authorName: z.string().trim().max(80).optional(),
  currentPath: z.string().trim().max(300).optional(),
  dietaryRestrictions: z
    .object({
      avoidAllergens: z.array(AllergenKeySchema).optional(),
      dietaryNotes: z.string().trim().max(500).nullable().optional(),
    })
    .optional(),
})

function formatCurrentDate(): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date())
}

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

          const pageContext = parsed.data.pageContext ?? null
          const settings = getAppSettings()
          const library = getLibrarySnapshotForAi()
          const authorName = resolveAuthorName(request.headers, parsed.data.authorName)
          const userKey = resolveUserKey(request.headers, parsed.data.authorName)
          const serverProfile = getUserProfile(userKey)
          const dietaryRestrictions =
            serverProfile.updatedAt !== null
              ? {
                  avoidAllergens: serverProfile.avoidAllergens,
                  dietaryNotes: serverProfile.dietaryNotes,
                }
              : parsed.data.dietaryRestrictions
                ? {
                    avoidAllergens: normalizeAllergens(
                      parsed.data.dietaryRestrictions.avoidAllergens ?? [],
                    ),
                    dietaryNotes: parsed.data.dietaryRestrictions.dietaryNotes ?? null,
                  }
                : undefined

          const globalContext: KitchenAssistantGlobalContext = {
            authorName,
            currentDate: formatCurrentDate(),
            defaultAltitudeFt: settings.defaultAltitudeFt,
            altitudeDefaultOn: settings.altitudeDefaultOn,
            library,
            currentPath: parsed.data.currentPath ?? null,
            dietaryRestrictions,
          }

          const validUiMessages = parsed.data.messages
            .filter(
              (m): m is UIMessage =>
                (m.role === 'user' || m.role === 'assistant') && Array.isArray(m.parts),
            )
            .slice(-30)

          if (validUiMessages.length === 0) {
            return Response.json({ error: 'No chat messages provided' }, { status: 400 })
          }

          const tools = createKitchenAssistantTools({ pageContext, globalContext })
          const modelMessages = await convertToModelMessages(validUiMessages, {
            tools,
            ignoreIncompleteToolCalls: true,
          })

          const result = streamKitchenAssistant({
            messages: modelMessages,
            pageContext,
            globalContext,
            tools,
          })

          return result.toUIMessageStreamResponse({
            sendReasoning: true,
            onError: (err) =>
              err instanceof Error ? err.message : 'Assistant stream error',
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
