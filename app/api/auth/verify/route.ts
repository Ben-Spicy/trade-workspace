import type { NextRequest } from 'next/server'
import { authReply, createRouteAuth, explainAuthError, passwordProblem, readAuthForm, sameOrigin, type AuthFlash } from '@/server/auth'

/** Checks the emailed code, then keeps the password typed on this form. */
export async function POST(request: NextRequest): Promise<Response> {
  const form = await request.formData()
  const { name, email, code, password, confirm } = readAuthForm(form)
  const route = createRouteAuth(request)
  const flash: AuthFlash = { email, name, tone: 'error', message: '' }
  const reply = (result: { ok: true } | AuthFlash) => authReply(request, route, '/register', result)

  if (!sameOrigin(request)) return reply({ ...flash, message: '请从本站的页面提交。' })
  if (!name) return reply({ ...flash, message: '先写上姓名。' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ ...flash, message: '邮箱格式不对。' })
  const passwordError = passwordProblem(password, confirm)
  if (passwordError) return reply({ ...flash, message: passwordError })
  if (!/^\d{6}$/.test(code)) return reply({ ...flash, message: '验证码是 6 位数字。' })

  let verified = await route.supabase.auth.verifyOtp({ email, token: code, type: 'signup' })
  if (verified.error) verified = await route.supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  if (verified.error || !verified.data.user) {
    return reply({ ...flash, message: explainAuthError(verified.error ?? { message: 'otp_expired', code: 'otp_expired' }, 'register') })
  }
  const updated = await route.supabase.auth.updateUser({ password, data: { display_name: name } })
  if (updated.error) return reply({ ...flash, message: explainAuthError(updated.error, 'register') })
  return reply({ ok: true })
}
