import { createFileRoute } from '@tanstack/react-router'
import { readUploadFile } from '@/server/media'

export const Route = createFileRoute('/api/uploads/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const splat = params._splat
        if (!splat) {
          return new Response('Not Found', { status: 404 })
        }

        const buffer = await readUploadFile(splat)
        if (!buffer) {
          return new Response('Not Found', { status: 404 })
        }

        const contentType = splat.endsWith('.webp')
          ? 'image/webp'
          : splat.endsWith('.png')
            ? 'image/png'
            : splat.endsWith('.jpg') || splat.endsWith('.jpeg')
              ? 'image/jpeg'
              : 'application/octet-stream'

        return new Response(new Uint8Array(buffer), {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'private, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
          },
        })
      },
    },
  },
})
