import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import {
  createComment,
  createRecipe,
  deleteComment,
  deleteFeedback,
  deletePhoto,
  generateShareToken,
  getAppSettings,
  getHomeContextForAi,
  getRecipeById,
  getRecipeByShareToken,
  getRecipeFamilyBundle,
  getUserProfile,
  listAllTags,
  listDeletedRecipes,
  listFeedback,
  listRecipeRevisions,
  listRecipes,
  permanentlyDeleteRecipe,
  promotePhotoToHero,
  restoreDeletedRecipe,
  restoreRecipeRevision,
  revokeShareToken,
  softDeleteRecipe,
  setRecipeFavorite,
  updateAppSettings,
  updateComment,
  updateFeedbackStatus,
  updateRecipe,
  upsertUserProfile,
  type RecipeSort,
} from './recipes'
import { listBackups, runSqliteBackup } from './backup'
import { extractHeaderIdentity, resolveAuthorName, resolveUserKey } from './identity'
import {
  estimateWeightsWithAi,
  extractRecipeWithAi,
  generateChatTitleWithAi,
  suggestHighAltitudeWithAi,
} from './ai'
import type { ImportedRemoteImage } from './url-fetcher'
import { AllergenKeySchema, RecipeInputSchema } from '@/lib/types'

export const getHeaderIdentityFn = createServerFn({ method: 'GET' }).handler(async () => {
  const headers = getRequestHeaders()
  const { name, email } = extractHeaderIdentity(headers)
  return {
    name,
    email,
    isAuthManaged: Boolean(name),
  }
})

export const getUserProfileFn = createServerFn({ method: 'GET' })
  .validator(
    z
      .object({
        fallbackName: z.string().trim().max(80).optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const userKey = resolveUserKey(getRequestHeaders(), data?.fallbackName)
    return getUserProfile(userKey)
  })

export const updateUserProfileFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      avoidAllergens: z.array(AllergenKeySchema),
      dietaryNotes: z.string().trim().max(500).nullable().optional(),
      fallbackName: z.string().trim().max(80).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    const userKey = resolveUserKey(headers, data.fallbackName)
    const displayName = resolveAuthorName(headers, data.fallbackName)
    return upsertUserProfile(userKey, {
      displayName,
      avoidAllergens: data.avoidAllergens,
      dietaryNotes: data.dietaryNotes ?? null,
    })
  })

export const setRecipeFavoriteFn = createServerFn({ method: 'POST' })
  .validator(z.object({
    recipeId: z.string().min(1),
    favorite: z.boolean(),
    fallbackName: z.string().trim().max(80).optional(),
  }))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    return setRecipeFavorite(
      resolveUserKey(headers, data.fallbackName),
      data.recipeId,
      data.favorite,
      resolveAuthorName(headers, data.fallbackName),
    )
  })

export const listRecipesFn = createServerFn({ method: 'GET' })
  .validator(
    z
      .object({
        q: z.string().optional(),
        tags: z.array(z.string()).optional(),
        recipeType: z.enum(['food', 'drink']).optional(),
        excludeAllergens: z.array(z.string()).optional(),
        sort: z.enum(['recent', 'cooked', 'alpha']).optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const recipes = listRecipes({
      q: data?.q,
      tags: data?.tags,
      recipeType: data?.recipeType,
      excludeAllergens: data?.excludeAllergens,
      sort: data?.sort as RecipeSort | undefined,
    })
    const allTags = listAllTags(data?.recipeType)
    const settings = getAppSettings()
    return { recipes, allTags, settings }
  })

export const getRecipeFn = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    const recipe = getRecipeById(data.id)
    const settings = getAppSettings()
    return { recipe, settings }
  })

export const getRecipeFamilyFn = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      id: z.string().min(1),
      remixId: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const bundle = getRecipeFamilyBundle(data.id, data.remixId)
    const settings = getAppSettings()
    return { bundle, settings }
  })

export const getPublicShareRecipeFn = createServerFn({ method: 'GET' })
  .validator(z.object({ token: z.string().min(1) }))
  .handler(async ({ data }) => {
    const recipe = getRecipeByShareToken(data.token)
    let fallbackHeroPhoto = null
    if (recipe && recipe.parentRecipeId && recipe.photos.length === 0) {
      const parent = getRecipeById(recipe.parentRecipeId)
      if (parent) {
        fallbackHeroPhoto =
          (parent.heroPhotoId
            ? parent.photos.find((p) => p.id === parent.heroPhotoId)
            : undefined) ??
          parent.photos[0] ??
          null
      }
    }
    const settings = getAppSettings()
    return {
      recipe,
      fallbackHeroPhoto,
      altitudeFt: settings.defaultAltitudeFt,
      isAuthenticated: Boolean(extractHeaderIdentity(getRequestHeaders()).name),
    }
  })

export const createRecipeFn = createServerFn({ method: 'POST' })
  .validator(RecipeInputSchema)
  .handler(async ({ data }) => {
    const authorName = resolveAuthorName(getRequestHeaders(), data.authorName)
    return createRecipe({ ...data, authorName })
  })

export const updateRecipeFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().min(1),
      input: RecipeInputSchema,
    }),
  )
  .handler(async ({ data }) => {
    const authorName = resolveAuthorName(getRequestHeaders(), data.input.authorName)
    return updateRecipe(data.id, { ...data.input, authorName })
  })

export const softDeleteRecipeFn = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1), authorName: z.string().optional() }))
  .handler(async ({ data }) => {
    const authorName = resolveAuthorName(getRequestHeaders(), data.authorName)
    softDeleteRecipe(data.id, authorName)
    return { ok: true }
  })

export const listDeletedRecipesFn = createServerFn({ method: 'GET' }).handler(async () => {
  return listDeletedRecipes()
})

export const restoreDeletedRecipeFn = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    return restoreDeletedRecipe(data.id)
  })

export const permanentlyDeleteRecipeFn = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    await permanentlyDeleteRecipe(data.id)
    return { ok: true }
  })

export const listRevisionsFn = createServerFn({ method: 'GET' })
  .validator(z.object({ recipeId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const recipe = getRecipeById(data.recipeId)
    const revisions = listRecipeRevisions(data.recipeId)
    return { recipe, revisions }
  })

export const restoreRevisionFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      recipeId: z.string().min(1),
      revisionId: z.string().min(1),
      authorName: z.string().trim().min(1),
    }),
  )
  .handler(async ({ data }) => {
    const authorName = resolveAuthorName(getRequestHeaders(), data.authorName)
    return restoreRecipeRevision(data.recipeId, data.revisionId, authorName)
  })

export const generateShareTokenFn = createServerFn({ method: 'POST' })
  .validator(z.object({ recipeId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const token = generateShareToken(data.recipeId)
    return { token }
  })

export const revokeShareTokenFn = createServerFn({ method: 'POST' })
  .validator(z.object({ recipeId: z.string().min(1) }))
  .handler(async ({ data }) => {
    revokeShareToken(data.recipeId)
    return { ok: true }
  })

export const listTagsFn = createServerFn({ method: 'GET' }).handler(async () => {
  return listAllTags()
})

export const createCommentFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      recipeId: z.string().min(1),
      authorName: z.string().trim().min(1).max(80),
      body: z.string().trim().min(1).max(4000),
      photoIds: z.array(z.string()).max(4).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const authorName = resolveAuthorName(getRequestHeaders(), data.authorName)
    return createComment({ ...data, authorName })
  })

export const updateCommentFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      commentId: z.string().min(1),
      body: z.string().trim().min(1).max(4000),
      authorName: z.string().trim().min(1).max(80).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const authorName =
      data.authorName !== undefined
        ? resolveAuthorName(getRequestHeaders(), data.authorName)
        : undefined
    return updateComment({ commentId: data.commentId, body: data.body, authorName })
  })

export const deleteCommentFn = createServerFn({ method: 'POST' })
  .validator(z.object({ commentId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await deleteComment(data.commentId)
    return { ok: true }
  })

export const deletePhotoFn = createServerFn({ method: 'POST' })
  .validator(z.object({ photoId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await deletePhoto(data.photoId)
    return { ok: true }
  })

export const promotePhotoToHeroFn = createServerFn({ method: 'POST' })
  .validator(z.object({ recipeId: z.string().min(1), photoId: z.string().min(1) }))
  .handler(async ({ data }) => {
    promotePhotoToHero(data.recipeId, data.photoId)
    return { ok: true }
  })

export const getAppSettingsFn = createServerFn({ method: 'GET' }).handler(async () => {
  return getAppSettings()
})

export const getSettingsPageDataFn = createServerFn({ method: 'GET' }).handler(async () => {
  return {
    settings: getAppSettings(),
    backups: listBackups(),
    deletedCount: listDeletedRecipes().length,
    feedback: listFeedback(),
  }
})

export const updateFeedbackStatusFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().min(1),
      status: z.enum(['open', 'resolved']),
    }),
  )
  .handler(async ({ data }) => {
    return updateFeedbackStatus(data.id, data.status)
  })

export const deleteFeedbackFn = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data }) => {
    deleteFeedback(data.id)
    return { ok: true }
  })

export const updateSettingsFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      defaultAltitudeFt: z.number().int().min(0).max(20000).optional(),
      altitudeDefaultOn: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    return updateAppSettings(data)
  })

export const triggerBackupFn = createServerFn({ method: 'POST' }).handler(async () => {
  const created = runSqliteBackup({ manual: true })
  const backups = listBackups()
  return { created, backups }
})

export const getHomeAiContextFn = createServerFn({ method: 'GET' }).handler(async () => {
  return getHomeContextForAi()
})

export const ingestRecipeAiFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      mode: z.enum(['text', 'url', 'photo']),
      text: z.string().optional(),
      url: z.string().optional(),
      images: z.array(z.object({ dataUrl: z.string() })).max(4).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const existingTags = listAllTags().map((t) => t.name)
    const settings = getAppSettings()

    if (data.mode === 'url') {
      throw new Error(
        'Extract from URL is coming soon. Please paste recipe text or upload a photo instead.',
      )
    }

    if (data.mode === 'photo') {
      if (!data.images || data.images.length === 0) {
        throw new Error('Please upload at least one photo')
      }
      const extracted = await extractRecipeWithAi({
        images: data.images,
        existingTags,
        altitudeFt: settings.defaultAltitudeFt,
      })
      return {
        extracted,
        sourceUrl: null as string | null,
        importedImages: [] as ImportedRemoteImage[],
      }
    }

    if (!data.text?.trim()) {
      throw new Error('Please paste recipe text')
    }
    const extracted = await extractRecipeWithAi({
      text: data.text,
      existingTags,
      altitudeFt: settings.defaultAltitudeFt,
    })
    return {
      extracted,
      sourceUrl: null as string | null,
      importedImages: [] as ImportedRemoteImage[],
    }
  })

export const estimateWeightsAiFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      ingredients: z.array(
        z.object({
          quantity: z.number().nullable(),
          unit: z.string().nullable(),
          name: z.string(),
          note: z.string().nullable(),
        }),
      ),
    }),
  )
  .handler(async ({ data }) => {
    return estimateWeightsWithAi(data.ingredients)
  })

export const suggestAltitudeAiFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      title: z.string(),
      ovenTempF: z.number().int().nullable(),
      cookTimeMin: z.number().int().nullable(),
      panSize: z.string().nullable(),
      ingredients: z.array(
        z.object({
          quantity: z.number().nullable(),
          unit: z.string().nullable(),
          name: z.string(),
          note: z.string().nullable(),
        }),
      ),
      steps: z.array(z.string()),
    }),
  )
  .handler(async ({ data }) => {
    const settings = getAppSettings()
    return suggestHighAltitudeWithAi({
      ...data,
      altitudeFt: settings.defaultAltitudeFt,
    })
  })

export const generateChatTitleAiFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      messages: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().trim().min(1).max(1000),
          }),
        )
        .min(1)
        .max(6),
      recipeTitle: z.string().trim().max(200).nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const title = await generateChatTitleWithAi(data)
    return { title }
  })
