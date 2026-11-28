import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { nanoid } from 'nanoid'
import { getUploadsDir } from './env'

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024 // 20 MB

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/avif',
  'image/gif',
])

export interface ProcessedImageResult {
  filePath: string // relative to uploads dir, e.g. "2026-11/abc123.webp"
  thumbPath: string // relative to uploads dir, e.g. "2026-11/abc123-thumb.webp"
  width: number
  height: number
}

export function isAllowedImageMime(mimeType: string): boolean {
  return ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
}

/**
 * Processes an uploaded image buffer with sharp:
 * - Auto-orients from EXIF metadata (.rotate())
 * - Resizes main image to max 1600px (preserving aspect ratio, no upscaling) as WebP
 * - Generates a 400px thumbnail as WebP
 */
export async function processAndSaveImage(
  buffer: Buffer,
): Promise<ProcessedImageResult> {
  if (buffer.byteLength === 0) {
    throw new Error('Uploaded file is empty')
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds maximum size of 20 MB')
  }

  const now = new Date()
  const monthDir = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  const uploadsRoot = getUploadsDir()
  const targetDir = path.join(uploadsRoot, monthDir)
  await fs.mkdir(targetDir, { recursive: true })

  const baseName = nanoid(16)
  const relFilePath = `${monthDir}/${baseName}.webp`
  const relThumbPath = `${monthDir}/${baseName}-thumb.webp`

  const fullAbs = path.join(uploadsRoot, relFilePath)
  const thumbAbs = path.join(uploadsRoot, relThumbPath)

  const mainInfo = await sharp(buffer, { failOn: 'none' })
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toFile(fullAbs)

  await sharp(buffer, { failOn: 'none' })
    .rotate()
    .resize({
      width: 400,
      height: 400,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 78 })
    .toFile(thumbAbs)

  return {
    filePath: relFilePath,
    thumbPath: relThumbPath,
    width: mainInfo.width,
    height: mainInfo.height,
  }
}

/**
 * Safely resolves a relative upload path inside DATA_DIR/uploads, blocking directory traversal.
 */
export function resolveSafeUploadPath(relativePath: string): string | null {
  const uploadsRoot = path.resolve(getUploadsDir())
  const normalized = relativePath.replace(/^\/+/, '')
  if (!normalized || normalized.includes('\0')) return null
  const resolved = path.resolve(uploadsRoot, normalized)
  if (!resolved.startsWith(uploadsRoot + path.sep)) return null
  return resolved
}

export async function deleteUploadFiles(filePath: string, thumbPath: string): Promise<void> {
  for (const rel of [filePath, thumbPath]) {
    const abs = resolveSafeUploadPath(rel)
    if (abs) {
      await fs.unlink(abs).catch(() => {})
    }
  }
}

export async function readUploadFile(relativePath: string): Promise<Buffer | null> {
  const abs = resolveSafeUploadPath(relativePath)
  if (!abs) return null
  try {
    return await fs.readFile(abs)
  } catch {
    return null
  }
}
