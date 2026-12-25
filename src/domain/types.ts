export type StrategyStatus = 'active' | 'watching' | 'archived'
export type Direction = 'long' | 'short'
export type TradeStatus = 'open' | 'closed'
export type Execution =
  | 'as_planned'
  | 'early_entry'
  | 'moved_stop'
  | 'late_exit'
  | 'size_off'
  | 'other'

export interface Account {
  id: string
  name: string
  venue: string
  baseCurrency: string
  startingEquity: number
}

export interface Settings {
  traderName: string
  timezone: string
  riskCapPct: number
  defaultAccountId: string | null
}

export interface StrategyRule {
  title: string
  body: string
}

export interface Strategy {
  id: string
  name: string
  status: StrategyStatus
  summary: string
  marketNote: string
  currentVersion: string
  createdAt: string
  updatedAt: string
  sortOrder: number
}

export interface StrategyVersion {
  id: string
  strategyId: string
  versionLabel: string
  changeNote: string
  rules: StrategyRule[]
  createdAt: string
}

export interface ResearchNote {
  id: string
  strategyId: string
  title: string
  body: string
  createdAt: string
}

export interface Trade {
  id: string
  accountId: string
  strategyId: string | null
  versionLabel: string
  symbol: string
  venueLabel: string
  direction: Direction
  status: TradeStatus
  timeframe: string
  entryAt: string
  exitAt: string | null
  entryPrice: number
  exitPrice: number | null
  /** Margin put in at entry, such as 100 USDT. Position size is this amount times leverage, divided by the entry price. */
  entryNotional: number | null
  /** Leverage multiple. Null on rows recorded before this field existed. */
  leverage: number | null
  /** Planned take-profit price. Null on older rows recorded before this field existed. */
  takeProfit: number | null
  /** The strategy take-profit line this price is planned against. Empty when the strategy has none. */
  takeProfitRule: string
  /** The strategy stop line this stop price is planned against. Empty when the strategy has none. */
  stopRule: string
  quantity: number
  quantityUnit: string
  quoteCurrency: string
  initialStop: number
  fees: number
  slippage: number
  execution: Execution
  factNote: string
  decisionNote: string
  createdAt: string
  updatedAt: string
}

export interface Review {
  id: string
  tradeId: string
  facts: string
  decision: string
  lesson: string
  nextAction: string
  createdAt: string
  updatedAt: string
}

export interface Attachment {
  id: string
  tradeId: string | null
  strategyId: string | null
  storagePath: string
  fileName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
}

export interface DisciplineRule {
  id: string
  body: string
  sortOrder: number
  active: boolean
}

/** A written reflection. Importance runs from 0 to 100; above 80 the card border turns red. */
export interface Insight {
  id: string
  name: string
  kind: 'list' | 'text'
  items: string[]
  body: string
  /** 0–100. Larger numbers are more important. Missing on rows saved before this field existed. */
  importance: number
  createdAt: string
  updatedAt: string
  sortOrder: number
}

export interface Ledger {
  accounts: Account[]
  settings: Settings
  strategies: Strategy[]
  versions: StrategyVersion[]
  notes: ResearchNote[]
  trades: Trade[]
  reviews: Review[]
  attachments: Attachment[]
  rules: DisciplineRule[]
  insights: Insight[]
}

export interface TradeDraft {
  accountId: string
  strategyId: string
  versionLabel: string
  symbol: string
  direction: Direction
  status: TradeStatus
  timeframe: string
  entryAt: string
  exitAt: string
  entryPrice: string
  exitPrice: string
  entryNotional: string
  leverage: string
  takeProfit: string
  takeProfitRule: string
  stopRule: string
  quantity: string
  quantityUnit: string
  quoteCurrency: string
  initialStop: string
  fees: string
  slippage: string
  execution: Execution
  factNote: string
  decisionNote: string
}

export const EXECUTION_LABEL: Record<Execution, string> = {
  as_planned: '按计划',
  early_entry: '提前入场',
  moved_stop: '移动止损',
  late_exit: '延迟退出',
  size_off: '仓位偏离',
  other: '其他偏离',
}

export const STATUS_LABEL: Record<StrategyStatus, string> = {
  active: '执行中',
  watching: '观察中',
  archived: '已归档',
}

export const EMPTY_SETTINGS: Settings = {
  traderName: '',
  timezone: 'Asia/Shanghai',
  riskCapPct: 0.5,
  defaultAccountId: null,
}
