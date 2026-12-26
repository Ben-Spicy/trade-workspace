import { removeAttachment, renameAttachment, signedFileUrl } from '@/data/cloud'
import { noContent, readJson, run } from '@/server/http'
import { sessionClient } from '@/server/supabase'

/** Returns a short-lived URL for one stored file. */
export function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return run(async () => {
    const { id } = await context.params
    const url = await signedFileUrl(await sessionClient(), id)
    return Response.json({ url })
  })
}

/** Renames one stored file. */
export function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return run(async () => {
    const { id } = await context.params
    const body = await readJson<{ fileName?: unknown }>(request)
    if (typeof body.fileName !== 'string') throw new Error('文件名不能为空')
    await renameAttachment(await sessionClient(), id, body.fileName)
    return noContent()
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
