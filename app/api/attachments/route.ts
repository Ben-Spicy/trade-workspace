import { uploadFiles } from '@/data/cloud'
import { run } from '@/server/http'
import { sessionClient } from '@/server/supabase'

/** Stores uploaded files and links them to a trade or a strategy. */
export function POST(request: Request): Promise<Response> {
  return run(async () => {
    const form = await request.formData()
    const files = form.getAll('files').filter((item): item is File => item instanceof File)
    if (files.length === 0) throw new Error('没有选择文件')
    const tradeId = form.get('tradeId')
    const strategyId = form.get('strategyId')
    const created = await uploadFiles(await sessionClient(), files, {
      tradeId: typeof tradeId === 'string' && tradeId ? tradeId : null,
      strategyId: typeof strategyId === 'string' && strategyId ? strategyId : null,
    })
    return Response.json(created)
  })
}
