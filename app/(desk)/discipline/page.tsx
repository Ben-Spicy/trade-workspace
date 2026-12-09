import type { Metadata } from 'next'
import { DisciplinePage } from '@/screens/discipline'

export const metadata: Metadata = { title: '风险与纪律' }

/** Risk ceiling and the rules that were or were not kept. */
export default function Page() {
  return <DisciplinePage />
}
