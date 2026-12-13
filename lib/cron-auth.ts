import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * Check `Authorization: Bearer <CRON_SECRET>` in constant time.
 * Both sides are hashed first so the comparison never leaks the secret's length.
 */
export function isAuthorizedCron(authHeader: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !authHeader) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(authHeader), digest(`Bearer ${secret}`))
}

/**
 * Ping the dead-man's-switch monitor (healthchecks.io or similar) when
 * HEALTHCHECK_PING_URL is set. A missing ping is what raises the alarm, so a
 * failed ping is logged and otherwise ignored.
 */
export async function pingHealthcheck(outcome: 'success' | 'fail'): Promise<void> {
  const base = process.env.HEALTHCHECK_PING_URL
  if (!base) return
  const url = outcome === 'fail' ? `${base.replace(/\/$/, '')}/fail` : base
  try {
    await fetch(url, { method: 'POST', signal: AbortSignal.timeout(5000), cache: 'no-store' })
  } catch (err) {
    console.warn('Healthcheck ping failed:', err instanceof Error ? err.message : err)
  }
}
