import type { NextRequest } from 'next/server'
import { authReply, createRouteAuth, explainAuthError, readAuthForm, sameOrigin, type AuthFlash } from '@/server/auth'

/** Signs in with the email and password. */
export async function POST(request: NextRequest): Promise<Response> {
  const form = await request.formData()
  const { email, password } = readAuthForm(form)
  const route = createRouteAuth(request)
  const flash: AuthFlash = { email, name: '', tone: 'error', message: '' }
  const reply = (result: { ok: true } | AuthFlash) => authReply(request, route, '/login', result)

  if (!sameOrigin(request)) return reply({ ...flash, message: '请从本站的页面提交。' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ ...flash, message: '邮箱格式不对。' })
  if (!password) return reply({ ...flash, message: '先填写密码。' })

  const signed = await route.supabase.auth.signInWithPassword({ email, password })
  if (signed.error || !signed.data.user) {
    return reply({ ...flash, message: explainAuthError(signed.error ?? { message: 'invalid_credentials', code: 'invalid_credentials' }, 'login') })
  }
  return reply({ ok: true })
}
