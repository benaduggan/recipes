import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  deleteUploadFiles,
  processAndSaveImage,
  readUploadFile,
  resolveSafeUploadPath,
} from '@/server/media'

describe('sharp media pipeline & path safety', () => {
  let tmpDir: string

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-media-'))
    process.env.DATA_DIR = tmpDir
  })

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('resizes oversized images to <=1600px WebP + 400px WebP thumbnail', async () => {
    const bigImg = await sharp({
      create: {
        width: 2400,
        height: 1800,
        channels: 3,
        background: { r: 232, g: 184, b: 75 },
      },
    })
      .jpeg()
      .toBuffer()

    const processed = await processAndSaveImage(bigImg)
    expect(processed.filePath.endsWith('.webp')).toBe(true)
    expect(processed.thumbPath.endsWith('-thumb.webp')).toBe(true)
    expect(processed.width).toBeLessThanOrEqual(1600)
    expect(processed.height).toBeLessThanOrEqual(1600)

    const thumbBuf = await readUploadFile(processed.thumbPath)
    expect(thumbBuf).not.toBeNull()
    const thumbMeta = await sharp(thumbBuf!).metadata()
    expect(thumbMeta.format).toBe('webp')
    expect(thumbMeta.width).toBeLessThanOrEqual(400)

    await deleteUploadFiles(processed.filePath, processed.thumbPath)
    expect(await readUploadFile(processed.filePath)).toBeNull()
  })

  it('blocks directory traversal paths', () => {
    expect(resolveSafeUploadPath('../recipes.db')).toBeNull()
    expect(resolveSafeUploadPath('../../etc/passwd')).toBeNull()
    expect(resolveSafeUploadPath('2026-11/safe.webp')).not.toBeNull()
  })
})
