import type { NextRequest } from 'next/server'
import { createRouteAuth, sameOrigin } from '@/server/auth'

/** Ends the session and returns to the login page. */
export async function POST(request: NextRequest): Promise<Response> {
  const { supabase, redirect } = createRouteAuth(request)
  if (!sameOrigin(request)) return redirect('/login')
  await supabase.auth.signOut()
  return redirect('/login')
}
