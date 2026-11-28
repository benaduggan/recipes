import { createFileRoute } from '@tanstack/react-router'
import { getSqlite } from '@/server/db'

export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const sqlite = getSqlite()
          const row = sqlite.prepare('SELECT 1 AS ok').get() as { ok: number }
          return Response.json(
            {
              status: row?.ok === 1 ? 'ok' : 'degraded',
              timestamp: new Date().toISOString(),
            },
            { status: 200 },
          )
        } catch (err) {
          return Response.json(
            {
              status: 'error',
              message: err instanceof Error ? err.message : 'Database check failed',
            },
            { status: 500 },
          )
        }
      },
    },
  },
})
