import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Refreshes the auth cookies and keeps the desk behind a signed-in session.
 * @param request - The incoming request
 * @returns The continued response, a login redirect, or a 401 for the API
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  let response = NextResponse.next({ request })
  if (!url || !key) return response

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  const { data } = await supabase.auth.getUser()
  const user = data.user
  const path = request.nextUrl.pathname
  const isAuthPage = path === '/login' || path === '/register'
  const isPublic = isAuthPage || path.startsWith('/api/auth') || path.startsWith('/auth/callback')

  if (!user && path.startsWith('/api') && !path.startsWith('/api/auth')) {
    const denied = NextResponse.json({ error: '请先登录' }, { status: 401 })
    response.cookies.getAll().forEach((cookie) => denied.cookies.set(cookie))
    return denied
  }
  if (!user && !isPublic) return withCookies(response, NextResponse.redirect(new URL('/login', request.url)))
  if (user && isAuthPage) return withCookies(response, NextResponse.redirect(new URL('/', request.url)))
  return response
}

/**
 * Copies refreshed session cookies onto a response built separately.
 * @param source - Response that received the auth cookies
 * @param target - Redirect or JSON response to return
 * @returns The target response
 */
function withCookies(source: NextResponse, target: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => target.cookies.set(cookie))
  return target
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/attachments|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
