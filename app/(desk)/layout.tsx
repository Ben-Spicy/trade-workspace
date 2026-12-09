import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { DeskFrame } from '@/components/desk-frame'
import { currentUser } from '@/server/auth'

/** Every work surface shares one ledger and one rail. */
export default async function DeskLayout({ children }: { children: ReactNode }) {
  const user = await currentUser()
  if (!user) redirect('/login')
  return <DeskFrame userName={user.name || user.email}>{children}</DeskFrame>
}
