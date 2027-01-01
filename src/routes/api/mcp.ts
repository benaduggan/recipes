import { createFileRoute } from '@tanstack/react-router'
import { handleMcpHttpRequest } from '@/server/mcp'

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      POST: async ({ request }) => handleMcpHttpRequest(request),
      GET: async ({ request }) => handleMcpHttpRequest(request),
      DELETE: async ({ request }) => handleMcpHttpRequest(request),
    },
  },
})
