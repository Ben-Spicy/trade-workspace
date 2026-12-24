import { saveSettings } from '@/data/cloud'
import type { Settings } from '@/domain/types'
import { noContent, readJson, run } from '@/server/http'
import { sessionClient } from '@/server/supabase'

/** Upserts the signed-in account's settings row. */
export function PUT(request: Request): Promise<Response> {
  return run(async () => {
    await saveSettings(await sessionClient(), await readJson<Settings>(request))
    return noContent()
  })
}
