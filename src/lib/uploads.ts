export interface PendingPhotoUpload {
  file: File
  setAsHero: boolean
}

/**
 * Uploads queued photos to a newly created recipe/remix, surfacing any HTTP/processing errors.
 */
export async function uploadPendingPhotos(
  recipeId: string,
  uploadedBy: string,
  pendingPhotos: PendingPhotoUpload[],
): Promise<void> {
  for (const item of pendingPhotos) {
    const fd = new FormData()
    fd.append('file', item.file)
    fd.append('recipeId', recipeId)
    fd.append('uploadedBy', uploadedBy)
    fd.append('setAsHero', String(item.setAsHero))

    const res = await fetch('/api/uploads', { method: 'POST', body: fd })
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(data.error || `Failed to upload photo "${item.file.name}"`)
    }
  }
}
