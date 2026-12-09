import type { Metadata } from 'next'
import { StrategiesPage } from '@/screens/strategies'

export const metadata: Metadata = { title: '策略研究' }

/** Strategy list. Results are counted from linked trades. */
export default function Page() {
  return <StrategiesPage />
}
