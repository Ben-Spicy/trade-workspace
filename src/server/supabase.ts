import type { SupabaseClient } from '@supabase/supabase-js'
import { createAuthClient } from '@/server/auth'
import { HttpError } from '@/server/http'

/**
 * Cookie-bound client for ledger routes. The publishable key alone is not enough.
 * @returns A Supabase client that carries the signed-in session
 * @throws {HttpError} When nobody is signed in
 */
export async function sessionClient(): Promise<SupabaseClient> {
  const supabase = await createAuthClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) throw new HttpError('请先登录', 401)
  return supabase
}
