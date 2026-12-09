import type { Metadata } from 'next'
import { TradesPage } from '@/screens/trades'

export const metadata: Metadata = { title: '交易记录' }

/** The fill ledger. */
export default function Page() {
  return <TradesPage />
}
