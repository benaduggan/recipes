export interface HeaderIdentity {
  name: string | null
  email: string | null
}

/**
 * Extracts verified user identity from Caddy (`caddy-security` `inject headers with claims`)
 * or standard reverse-proxy identity headers.
 */
export function extractHeaderIdentity(headers: Headers): HeaderIdentity {
  const rawName =
    headers.get('x-token-user-name') ||
    headers.get('remote-name') ||
    headers.get('x-forwarded-user') ||
    ''
  const rawEmail =
    headers.get('x-token-user-email') || headers.get('remote-email') || ''

  let name = rawName.trim()
  const email = rawEmail.trim() || null

  if (!name && email && email.includes('@')) {
    const local = email.split('@')[0]
    name = local.charAt(0).toUpperCase() + local.slice(1)
  }

  return {
    name: name || null,
    email,
  }
}

/**
 * Authoritatively prefers Caddy-injected auth identity when present,
 * falling back to client-supplied name (for local dev without Caddy).
 */
export function resolveAuthorName(headers: Headers, fallbackName?: string): string {
  const fromAuth = extractHeaderIdentity(headers).name
  if (fromAuth) return fromAuth
  const cleanFallback = (fallbackName || '').trim()
  if (cleanFallback) return cleanFallback
  return 'Family Member'
}
