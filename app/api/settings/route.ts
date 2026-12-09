import { saveSettings, serverClient } from '@/data/cloud'
import type { Settings } from '@/domain/types'
import { noContent, readJson, run } from '@/server/http'

/** Upserts the single settings row. */
export function PUT(request: Request): Promise<Response> {
  return run(async () => {
    await saveSettings(serverClient(), await readJson<Settings>(request))
    return noContent()
  })
}
