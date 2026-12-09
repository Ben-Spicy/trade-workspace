import type { Metadata } from 'next'
import { AuthForm } from '@/components/auth-form'
import { readAuthFlash } from '@/server/auth'

export const metadata: Metadata = { title: '登录' }

/** Email code sign-in. */
export default async function LoginPage() {
  const notice = await readAuthFlash()
  return <AuthForm mode="login" notice={notice} />
}
