import type { Metadata } from 'next'
import { OverviewPage } from '@/screens/overview'

export const metadata: Metadata = { title: '交易总览' }

/** Opening view: the last plan against the account, not a ticker. */
export default function Page() {
  return <OverviewPage />
}
