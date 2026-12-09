import type { Metadata } from 'next'
import { RecordPage } from '@/screens/record'

export const metadata: Metadata = { title: '记录交易' }

/** Edit one existing fill. */
export default function Page() {
  return <RecordPage />
}
