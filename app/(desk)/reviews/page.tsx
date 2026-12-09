import type { Metadata } from 'next'
import { ReviewsPage } from '@/screens/reviews'

export const metadata: Metadata = { title: '交易复盘' }

/** Reviews that stay separate from the fill prices. */
export default function Page() {
  return <ReviewsPage />
}
