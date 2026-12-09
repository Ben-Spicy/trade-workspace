import type { Metadata } from 'next'
import { AuthForm } from '@/components/auth-form'
import { readAuthFlash } from '@/server/auth'

export const metadata: Metadata = { title: '注册' }

/** Registration with a name, an email, and the code sent to that email. */
export default async function RegisterPage() {
  const notice = await readAuthFlash()
  return <AuthForm mode="register" notice={notice} />
}
