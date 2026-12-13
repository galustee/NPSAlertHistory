import { getPark } from '@/lib/queries'
import { alertJson, fail, handle, ok } from '@/lib/api-v1'
import { parkCodeSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params
    if (!parkCodeSchema.safeParse(code).success) return fail(400, 'Invalid park code')
    const data = await getPark(code)
    if (!data) return fail(404, 'Park not found')
    const { park, current, past } = data
    return ok({
      park: { park_code: park.park_code, name: park.name, designation: park.designation },
      current: current.map((a) => alertJson(park.park_code, a, false)),
      past: past.map((a) => alertJson(park.park_code, a, false)),
    })
  })
}
