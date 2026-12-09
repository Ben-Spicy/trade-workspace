import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'

const FLASH = 'auth-notice'

export interface AuthFlash {
  tone: 'sent' | 'error'
  message: string
  email: string
  name: string
}

interface PendingCookie {
  name: string
  value: string
  options?: CookieOptions
}

/**
 * Reads the Supabase URL and publishable key.
 * @returns The two values the auth client needs
 * @throws When either env value is missing
 */
function authEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('还没有配置 Supabase 地址和 key')
  return { url, key }
}

/**
 * Server client whose session lives in the request cookies.
 * Used by layouts, where the response is not built by hand.
 * @returns A Supabase client bound to the incoming cookies
 * @throws When the Supabase env is missing
 */
export async function createAuthClient() {
  const cookieStore = await cookies()
  const { url, key } = authEnv()
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // A Server Component cannot write cookies. The proxy refreshes the session.
        }
      },
    },
  })
}

/**
 * Reads the signed-in person.
 * @returns The display name and email, or null when nobody is signed in
 */
export async function currentUser(): Promise<{ name: string; email: string } | null> {
  const supabase = await createAuthClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return null
  const meta = data.user.user_metadata
  const name = typeof meta.display_name === 'string' && meta.display_name.trim() ? meta.display_name.trim() : ''
  return { name, email: data.user.email ?? '' }
}

/**
 * Reads the one-time notice left by an auth route.
 * @returns The notice, or null when the cookie is absent or unreadable
 */
export async function readAuthFlash(): Promise<AuthFlash | null> {
  const jar = await cookies()
  const raw = jar.get(FLASH)?.value
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const notice = parsed as Partial<AuthFlash>
    if ((notice.tone !== 'sent' && notice.tone !== 'error') || typeof notice.message !== 'string') return null
    return {
      tone: notice.tone,
      message: notice.message,
      email: typeof notice.email === 'string' ? notice.email : '',
      name: typeof notice.name === 'string' ? notice.name : '',
    }
  } catch {
    return null
  }
}

/**
 * Auth client for a route that returns its own redirect.
 * Session cookies are copied onto that redirect, because a handmade response
 * does not inherit cookies set through `cookies()`.
 * @param request - The incoming request
 * @returns The client and a redirect helper
 * @throws When the Supabase env is missing
 */
export function createRouteAuth(request: NextRequest) {
  const pending: PendingCookie[] = []
  const { url, key } = authEnv()
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value)
          pending.push({ name, value, options })
        })
      },
    },
  })

  /**
   * Copies session cookies onto a response this route built itself.
   * @param response - Redirect or JSON response
   * @returns The same response
   */
  function withSession(response: NextResponse): NextResponse {
    pending.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
    return response
  }

  /**
   * Redirects and carries the session cookies plus an optional notice.
   * @param path - Path on this site
   * @param flash - Notice the next page should show
   * @returns The redirect response
   */
  function redirect(path: string, flash?: AuthFlash): NextResponse {
    const response = NextResponse.redirect(new URL(path, request.url), 303)
    if (flash) {
      response.cookies.set(FLASH, JSON.stringify(flash), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 120 })
    }
    return withSession(response)
  }

  /**
   * JSON reply for the form when it stays on the page. Session cookies still go out.
   * @param body - Result payload
   * @param status - HTTP status
   * @returns The JSON response
   */
  function json(body: unknown, status = 200): NextResponse {
    return withSession(NextResponse.json(body, { status }))
  }

  return { supabase, redirect, json }
}

/**
 * Returns JSON when the form asked for it, otherwise redirects.
 * Passwords are never written into the notice cookie.
 * @param request - The incoming request
 * @param route - Redirect and JSON helpers for this request
 * @param back - Page to show when the form is not using fetch
 * @param result - Success, or a notice
 * @returns The response
 */
export function authReply(
  request: NextRequest,
  route: { redirect: (path: string, flash?: AuthFlash) => NextResponse; json: (body: unknown, status?: number) => NextResponse },
  back: string,
  result: { ok: true } | AuthFlash,
): NextResponse {
  if (request.headers.get('accept')?.includes('application/json')) {
    return 'ok' in result ? route.json({ ok: true }) : route.json(result, 400)
  }
  return 'ok' in result ? route.redirect('/') : route.redirect(back, result)
}

/**
 * Rejects a form post that did not come from this site.
 * @param request - The incoming request
 * @returns Whether the Origin header matches this request
 */
export function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/**
 * Turns a Supabase auth error into a sentence the form can show.
 * @param error - Error from Supabase Auth
 * @param mode - Which form sent the request
 * @returns Chinese copy for the form
 */
export function explainAuthError(error: { message: string; code?: string | null }, mode: 'login' | 'register'): string {
  const code = error.code ?? ''
  const text = error.message.toLowerCase()
  if (code === 'over_email_send_rate_limit' || text.includes('rate limit')) return '发送太频繁，等一会儿再试。'
  if (code === 'otp_expired' || code === 'otp_disabled') return '验证码不对，或已经过期。再发一次。'
  if (code === 'signup_disabled' || text.includes('signups not allowed') || text.includes('user not found')) {
    return mode === 'login' ? '这个邮箱还没有注册。' : '这个邮箱现在不能注册。'
  }
  if (code === 'invalid_credentials' || code === 'email_not_confirmed') {
    return code === 'email_not_confirmed' ? '这个邮箱还没验证。回到注册页填写验证码。' : '邮箱或密码不对。'
  }
  if (code === 'email_address_invalid') return '邮箱格式不对。'
  if (code === 'weak_password' || text.includes('password')) return '密码至少 8 位。'
  if (text.includes('already registered') || text.includes('already been registered')) return '这个邮箱已经注册。去登录。'
  return mode === 'login' ? '邮箱或密码不对。' : '没有完成。检查填写的内容后再试。'
}

/**
 * Checks the two password fields on registration.
 * @param password - First password
 * @param confirm - Password typed again
 * @returns A sentence when they cannot be used, otherwise null
 */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return '密码至少 8 位。'
  if (password !== confirm) return '两次密码不一致。'
  return null
}

/**
 * Reads the shared form fields.
 * @param form - Posted form data
 * @returns The posted account fields. Passwords are not trimmed, so a deliberate space still counts.
 */
export function readAuthForm(form: FormData): { mode: 'login' | 'register'; name: string; email: string; code: string; password: string; confirm: string } {
  const mode = form.get('mode') === 'register' ? 'register' : 'login'
  const name = String(form.get('name') ?? '').trim()
  const email = String(form.get('email') ?? '').trim()
  const code = String(form.get('code') ?? '').trim()
  const password = String(form.get('password') ?? '')
  const confirm = String(form.get('confirm') ?? '')
  return { mode, name, email, code, password, confirm }
}
