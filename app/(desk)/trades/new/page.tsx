import type { Metadata } from 'next'
import { RecordPage } from '@/screens/record'

export const metadata: Metadata = { title: '记录交易' }

/** A new fill, with the risk preview beside the form. */
export default function Page() {
  return <RecordPage />
}
