import { loadLedger, replaceLedger } from '@/data/cloud'
import type { Ledger } from '@/domain/types'
import { noContent, readJson, run } from '@/server/http'
import { sessionClient } from '@/server/supabase'

/** Loads the signed-in account's ledger. */
export function GET(): Promise<Response> {
  return run(async () => Response.json(await loadLedger(await sessionClient())))
}

/** Replaces that ledger with the posted book. */
export function PUT(request: Request): Promise<Response> {
  return run(async () => {
    await replaceLedger(await sessionClient(), await readJson<Ledger>(request))
    return noContent()
  })
}
