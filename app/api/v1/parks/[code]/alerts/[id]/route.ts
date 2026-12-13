import { getAlert } from '@/lib/queries'
import { alertJson, fail, handle, ok } from '@/lib/api-v1'
import { alertIdSchema, parkCodeSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export function GET(_req: Request, { params }: { params: Promise<{ code: string; id: string }> }) {
  return handle(async () => {
    const { code, id: rawId } = await params
    const id = decodeURIComponent(rawId)
    if (!parkCodeSchema.safeParse(code).success) return fail(400, 'Invalid park code')
    if (!alertIdSchema.safeParse(id).success) return fail(400, 'Invalid alert id')
    const data = await getAlert(code, id)
    if (!data) return fail(404, 'Alert not found')
    return ok({ alert: alertJson(data.park.park_code, data.alert, true) })
  })
}
