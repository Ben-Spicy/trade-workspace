import { noContent, run } from '@/server/http'
import { deleteRecord } from '@/server/records'

/** Deletes one row. Versions and reviews have no delete route. */
export function DELETE(_request: Request, context: { params: Promise<{ kind: string; id: string }> }): Promise<Response> {
  return run(async () => {
    const { kind, id } = await context.params
    await deleteRecord(kind, id)
    return noContent()
  })
}
