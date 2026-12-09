import { readJson, run, noContent } from '@/server/http'
import { saveRecord } from '@/server/records'

/** Inserts or updates one row. `kind` is accounts, strategies, versions, notes, trades, reviews, or rules. */
export function POST(request: Request, context: { params: Promise<{ kind: string }> }): Promise<Response> {
  return run(async () => {
    const { kind } = await context.params
    await saveRecord(kind, await readJson<unknown>(request))
    return noContent()
  })
}
