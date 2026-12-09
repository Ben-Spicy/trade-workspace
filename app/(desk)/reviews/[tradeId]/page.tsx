import type { Metadata } from 'next'
import { ReviewsPage } from '@/screens/reviews'

export const metadata: Metadata = { title: '交易复盘' }

/** One closed trade's review. */
export default function Page() {
  return <ReviewsPage />
}
