import { loadLedger, replaceLedger, serverClient } from '@/data/cloud'
import type { Ledger } from '@/domain/types'
import { noContent, readJson, run } from '@/server/http'

/** Loads the ledger stored in the Supabase project from `.env`. */
export function GET(): Promise<Response> {
  return run(async () => Response.json(await loadLedger(serverClient())))
}

/** Replaces that ledger with the posted book. */
export function PUT(request: Request): Promise<Response> {
  return run(async () => {
    await replaceLedger(serverClient(), await readJson<Ledger>(request))
    return noContent()
  })
}
