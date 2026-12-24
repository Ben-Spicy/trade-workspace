import { saveCardOrder } from '@/data/cloud'
import { noContent, readJson, run } from '@/server/http'
import { HttpError } from '@/server/http'
import { sessionClient } from '@/server/supabase'

interface OrderBody {
  kind?: unknown
  ids?: unknown
}

/** Writes strategy or insight card order for the signed-in account. */
export function PUT(request: Request): Promise<Response> {
  return run(async () => {
    const body = await readJson<OrderBody>(request)
    if (body.kind !== 'strategies' && body.kind !== 'insights') throw new HttpError('没有这个资源', 404)
    if (!Array.isArray(body.ids) || body.ids.some((id) => typeof id !== 'string')) throw new Error('顺序不是一组编号')
    await saveCardOrder(await sessionClient(), body.kind, body.ids)
    return noContent()
  })
}
