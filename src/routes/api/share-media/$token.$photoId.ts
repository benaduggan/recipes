import { createFileRoute } from '@tanstack/react-router'
import { getScopedSharePhoto } from '@/server/recipes'
import { readUploadFile } from '@/server/media'

/**
 * Strictly scoped public media route:
 * Serves ONLY the hero/gallery photos of the active recipe matching :token.
 * Comment photos and other recipes' photos return 404.
 */
export const Route = createFileRoute('/api/share-media/$token/$photoId')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { token, photoId } = params
        const photo = getScopedSharePhoto(token, photoId)
        if (!photo) {
          return new Response('Not Found', { status: 404 })
        }

        const url = new URL(request.url)
        const wantThumb = url.searchParams.get('size') === 'thumb'
        const targetPath = wantThumb ? photo.thumbPath : photo.filePath

        const buffer = await readUploadFile(targetPath)
        if (!buffer) {
          return new Response('Not Found', { status: 404 })
        }

        return new Response(new Uint8Array(buffer), {
          status: 200,
          headers: {
            'Content-Type': 'image/webp',
            'Cache-Control': 'public, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
            'X-Robots-Tag': 'noindex, nofollow',
          },
        })
      },
    },
  },
})
