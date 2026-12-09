import type { EmailOtpType } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import { createRouteAuth } from '@/server/auth'

const OTP_TYPES = new Set<EmailOtpType>(['signup', 'invite', 'magiclink', 'recovery', 'email', 'email_change'])

/** Finishes a confirmation link from the email, when the message includes one. */
export async function GET(request: NextRequest): Promise<Response> {
  const { supabase, redirect } = createRouteAuth(request)
  const code = request.nextUrl.searchParams.get('code')
  const tokenHash = request.nextUrl.searchParams.get('token_hash')
  const type = request.nextUrl.searchParams.get('type')
  if (code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(code)
    if (!exchanged.error) return redirect('/')
  }
  if (tokenHash && type && OTP_TYPES.has(type as EmailOtpType)) {
    const verified = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType })
    if (!verified.error) return redirect('/')
  }
  return redirect('/login', { tone: 'error', message: '这个链接已经失效。再发一次验证码。', email: '', name: '' })
}
