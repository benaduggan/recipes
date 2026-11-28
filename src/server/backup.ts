import fs from 'node:fs'
import path from 'node:path'
import { getBackupsDir } from './env'
import { getSqlite } from './db'
import type { BackupInfo } from '@/lib/types'

const MAX_RETAINED_BACKUPS = 12 // ~3 months of weekly snapshots

const globalForBackup = globalThis as unknown as {
  __recipesBackupTimer?: NodeJS.Timeout
}

function formatDateYmd(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatTimeHms(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const ss = String(date.getSeconds()).padStart(2, '0')
  return `${hh}${mm}${ss}`
}

/**
 * Creates an atomic online SQLite snapshot using VACUUM INTO
 * and prunes backups older than the 12 most recent weekly files.
 */
export function runSqliteBackup(options?: { manual?: boolean }): BackupInfo {
  const backupsDir = getBackupsDir()
  fs.mkdirSync(backupsDir, { recursive: true })

  const now = new Date()
  const ymd = formatDateYmd(now)
  const filename = options?.manual
    ? `recipes-${ymd}-${formatTimeHms(now)}.db`
    : `recipes-${ymd}.db`

  const targetPath = path.join(backupsDir, filename)
  const tempPath = path.join(backupsDir, `.${filename}.tmp-${process.pid}-${Date.now()}`)

  const sqlite = getSqlite()
  const escapedTemp = tempPath.replace(/'/g, "''")
  try {
    sqlite.exec(`VACUUM INTO '${escapedTemp}'`)
    fs.renameSync(tempPath, targetPath)
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath)
    } catch {
      // ignore cleanup error
    }
    throw err
  }

  pruneOldBackups(MAX_RETAINED_BACKUPS)

  const stat = fs.statSync(targetPath)
  return {
    filename,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  }
}

export function listBackups(): BackupInfo[] {
  const backupsDir = getBackupsDir()
  if (!fs.existsSync(backupsDir)) return []

  const files = fs
    .readdirSync(backupsDir)
    .filter((name) => /^recipes-\d{4}-\d{2}-\d{2}(?:-\d{6})?\.db$/.test(name))

  return files
    .map((filename) => {
      const stat = fs.statSync(path.join(backupsDir, filename))
      return {
        filename,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      }
    })
    .sort((a, b) => b.filename.localeCompare(a.filename))
}

export function pruneOldBackups(keepCount = MAX_RETAINED_BACKUPS): number {
  const backupsDir = getBackupsDir()
  if (!fs.existsSync(backupsDir)) return 0

  const all = listBackups()
  const toDelete = all.slice(keepCount)
  let deleted = 0
  for (const item of toDelete) {
    try {
      fs.unlinkSync(path.join(backupsDir, item.filename))
      deleted += 1
    } catch {
      // ignore
    }
  }
  return deleted
}

/**
 * Returns milliseconds until the next Sunday at 3:00 AM local time (respecting TZ).
 */
export function msUntilNextWeeklyBackup(now = new Date()): number {
  const next = new Date(now)
  next.setHours(3, 0, 0, 0)
  const daysUntilSunday = (7 - next.getDay()) % 7
  next.setDate(next.getDate() + daysUntilSunday)
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 7)
  }
  return Math.max(1000, next.getTime() - now.getTime())
}

/**
 * Starts the weekly (Sunday 3:00 AM) automatic SQLite backup scheduler.
 * Uses unref() so it never prevents clean process shutdown.
 */
export function startBackupScheduler(): void {
  if (globalForBackup.__recipesBackupTimer) return

  const scheduleNext = () => {
    const delay = msUntilNextWeeklyBackup()
    const timer = setTimeout(() => {
      try {
        const result = runSqliteBackup({ manual: false })
        console.log(
          `[backup] Weekly SQLite backup created: ${result.filename} (${result.sizeBytes} bytes)`,
        )
      } catch (err) {
        console.error('[backup] Failed weekly SQLite backup:', err)
      } finally {
        globalForBackup.__recipesBackupTimer = undefined
        scheduleNext()
      }
    }, delay)
    timer.unref()
    globalForBackup.__recipesBackupTimer = timer
  }

  scheduleNext()
}
