import { removeAttachment, signedFileUrl } from '@/data/cloud'
import { noContent, run } from '@/server/http'
import { sessionClient } from '@/server/supabase'

/** Returns a short-lived URL for one stored file. */
export function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return run(async () => {
    const { id } = await context.params
    const url = await signedFileUrl(await sessionClient(), id)
    return Response.json({ url })
  })
}

/** Removes the file from storage and the attachments table. */
export function DELETE(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return run(async () => {
    const { id } = await context.params
    await removeAttachment(await sessionClient(), id)
    return noContent()
  })
}
