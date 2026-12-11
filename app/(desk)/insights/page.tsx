import type { Metadata } from 'next'
import { InsightsPage } from '@/screens/insights'

export const metadata: Metadata = { title: '思想感悟' }

/** Written reflections, either a list or one passage. */
export default function Page() {
  return <InsightsPage />
}
