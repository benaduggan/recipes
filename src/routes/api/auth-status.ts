import { createFileRoute } from '@tanstack/react-router'
import { extractHeaderIdentity } from '@/server/identity'

export const Route = createFileRoute('/api/auth-status')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authenticated = Boolean(extractHeaderIdentity(request.headers).name)
        return Response.json(
          { authenticated },
          {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
          },
        )
      },
    },
  },
})
