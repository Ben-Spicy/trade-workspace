import type { Metadata } from 'next'
import { StrategiesPage } from '@/screens/strategies'

export const metadata: Metadata = { title: '策略研究' }

/** One strategy, still on the research surface. */
export default function Page() {
  return <StrategiesPage />
}
