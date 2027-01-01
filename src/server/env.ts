import path from 'node:path'

export function getDataDir(): string {
  return path.resolve(process.env.DATA_DIR || './data')
}

export function getDbPath(): string {
  return path.join(getDataDir(), 'recipes.db')
}

export function getUploadsDir(): string {
  return path.join(getDataDir(), 'uploads')
}

export function getBackupsDir(): string {
  return path.join(getDataDir(), 'backups')
}

export function getDefaultAltitudeFt(): number {
  const parsed = Number(process.env.DEFAULT_ALTITUDE_FT)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 5300
}

export function getOpenRouterApiKey(): string {
  return (process.env.OPENROUTER_API_KEY || '').trim()
}

export function getAiModel(): string {
  return (process.env.AI_MODEL || 'openai/gpt-6-luna').trim()
}

export function getOpenRouterBaseUrl(): string | undefined {
  const val = (process.env.OPENROUTER_BASE_URL || '').trim()
  return val || undefined
}

export function getPublicBaseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '')
}

export function getMcpApiKey(): string {
  return (process.env.MCP_API_KEY || '').trim()
}
