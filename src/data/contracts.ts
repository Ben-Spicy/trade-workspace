import type {
  Account,
  Attachment,
  AttachmentPhase,
  DisciplineRule,
  Insight,
  Ledger,
  ResearchNote,
  Review,
  Settings,
  Strategy,
  StrategyVersion,
  Trade,
} from '@/domain/types'

export interface CloudConfig {
  url: string
  key: string
}

export interface FileLink {
  tradeId?: string | null
  strategyId?: string | null
  phase?: AttachmentPhase
}

/** Persistence for the personal ledger. Local, Supabase, and the Next API share this surface. */
export interface LedgerStore {
  kind: 'local' | 'supabase'
  load(): Promise<Ledger>
  saveSettings(settings: Settings): Promise<void>
  saveAccount(account: Account): Promise<void>
  deleteAccount(id: string): Promise<void>
  saveStrategy(strategy: Strategy): Promise<void>
  deleteStrategy(id: string): Promise<void>
  saveVersion(version: StrategyVersion): Promise<void>
  saveNote(note: ResearchNote): Promise<void>
  deleteNote(id: string): Promise<void>
  saveTrade(trade: Trade): Promise<void>
  deleteTrade(id: string): Promise<void>
  saveReview(review: Review): Promise<void>
  saveRule(rule: DisciplineRule): Promise<void>
  deleteRule(id: string): Promise<void>
  saveInsight(insight: Insight): Promise<void>
  deleteInsight(id: string): Promise<void>
  saveStrategyOrder(ids: string[]): Promise<void>
  saveInsightOrder(ids: string[]): Promise<void>
  addFiles(files: File[], link: FileLink): Promise<Attachment[]>
  renameAttachment(id: string, fileName: string): Promise<void>
  saveAttachmentOrder(ids: string[]): Promise<void>
  deleteAttachment(attachment: Attachment): Promise<void>
  fileUrl(attachment: Attachment): Promise<string | null>
  replaceAll(ledger: Ledger, files?: Map<string, Blob>): Promise<void>
}
