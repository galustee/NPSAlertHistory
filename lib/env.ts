import { z } from 'zod'

/**
 * Server environment, validated once at import. A missing or malformed value
 * fails the build (route modules are evaluated while Next collects page data)
 * instead of failing a visitor's request later. See .env.example.
 */
const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_KEY: z.string().min(20),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  const missing = parsed.error.issues.map(issue => issue.path.join('.')).join(', ')
  throw new Error(`Invalid server environment: ${missing}. Copy .env.example to .env.local and fill it in.`)
}

export const env = parsed.data
