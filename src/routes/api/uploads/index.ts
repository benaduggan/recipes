import { createFileRoute } from '@tanstack/react-router'
import {
  deleteUploadFiles,
  isAllowedImageMime,
  MAX_UPLOAD_BYTES,
  processAndSaveImage,
} from '@/server/media'
import { addPhotoRecord, commentBelongsToRecipe, getRecipeById } from '@/server/recipes'
import { resolveAuthorName } from '@/server/identity'

export const Route = createFileRoute('/api/uploads/')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let savedPaths: { filePath: string; thumbPath: string } | null = null
        try {
          const formData = await request.formData()
          const file = formData.get('file')
          const recipeId = String(formData.get('recipeId') || '').trim()
          const commentId = String(formData.get('commentId') || '').trim() || null
          const caption = String(formData.get('caption') || '').trim() || null
          const uploadedBy = resolveAuthorName(
            request.headers,
            String(formData.get('uploadedBy') || '').trim(),
          )
          const setAsHero = String(formData.get('setAsHero') || '') === 'true'

          if (!(file instanceof File)) {
            return Response.json({ error: 'No image file provided' }, { status: 400 })
          }

          if (file.size > MAX_UPLOAD_BYTES) {
            return Response.json(
              { error: 'Image is too large (max 20 MB)' },
              { status: 413 },
            )
          }

          if (file.type && !isAllowedImageMime(file.type)) {
            return Response.json(
              { error: `Unsupported image type: ${file.type}` },
              { status: 415 },
            )
          }

          if (!recipeId) {
            return Response.json({ error: 'recipeId is required' }, { status: 400 })
          }

          const recipe = getRecipeById(recipeId)
          if (!recipe) {
            return Response.json({ error: 'Recipe not found' }, { status: 404 })
          }

          if (commentId && !commentBelongsToRecipe(commentId, recipeId)) {
            return Response.json(
              { error: 'Comment not found for this recipe' },
              { status: 404 },
            )
          }

          const arrayBuffer = await file.arrayBuffer()
          const buffer = Buffer.from(arrayBuffer)
          const processed = await processAndSaveImage(buffer)
          savedPaths = { filePath: processed.filePath, thumbPath: processed.thumbPath }

          const photo = addPhotoRecord({
            recipeId,
            commentId,
            filePath: processed.filePath,
            thumbPath: processed.thumbPath,
            caption,
            uploadedBy,
            setAsHero,
          })

          return Response.json({ photo }, { status: 201 })
        } catch (err) {
          if (savedPaths) {
            await deleteUploadFiles(savedPaths.filePath, savedPaths.thumbPath)
          }
          console.error('[upload] Error processing image:', err)
          return Response.json(
            { error: err instanceof Error ? err.message : 'Failed to upload photo' },
            { status: 500 },
          )
        }
      },
    },
  },
})
