import type { NextRequest } from 'next/server'
import { authReply, createRouteAuth, explainAuthError, readAuthForm, sameOrigin, type AuthFlash } from '@/server/auth'

/** Emails a 6-digit code. The only requirement is a usable email address. */
export async function POST(request: NextRequest): Promise<Response> {
  const form = await request.formData()
  const { name, email } = readAuthForm(form)
  const route = createRouteAuth(request)
  const flash: AuthFlash = { email, name, tone: 'error', message: '' }
  const reply = (result: { ok: true } | AuthFlash) => authReply(request, route, '/register', result)

  if (!sameOrigin(request)) return reply({ ...flash, message: '请从本站的页面提交。' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ ...flash, message: '邮箱格式不对。' })

  const redirectTo = new URL('/auth/callback', request.url).toString()
  const data = name ? { display_name: name } : undefined
  let sent = await route.supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: redirectTo, data },
  })
  if (sent.error && sent.error.message.toLowerCase().includes('redirect')) {
    sent = await route.supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, data },
    })
  }
  if (sent.error) return reply({ ...flash, message: explainAuthError(sent.error, 'register') })
  return reply({ tone: 'sent', message: `验证码已发到 ${email}。`, email, name })
}
