import type { Execution, Strategy, Trade, TradeStatus } from './types'
import { EXECUTION_LABEL } from './types'

const EXECUTION_BY_LABEL = Object.fromEntries(Object.entries(EXECUTION_LABEL).map(([key, label]) => [label, key])) as Record<string, Execution>

/**
 * Serializes trades to a CSV the ledger can read back.
 * @param trades Trades to export, already filtered by the caller.
 * @param strategyName Lookup from strategy id to its current name.
 */
export function tradesToCsv(trades: Trade[], strategyName: (id: string | null) => string): string {
  const header = ['编号', '入场时间', '出场时间', '标的', '市场', '方向', '策略', '版本', '周期', '状态', '入场价格', '出场价格', '入场金额', '止盈价格', '数量', '单位', '计价', '初始止损', '手续费', '滑点', '执行情况', '入场原因', '出场原因']
  const lines = trades.map((trade) => [
    trade.id,
    trade.entryAt,
    trade.exitAt ?? '',
    trade.symbol,
    trade.venueLabel,
    trade.direction === 'long' ? '做多' : '做空',
    strategyName(trade.strategyId),
    trade.versionLabel,
    trade.timeframe,
    trade.status === 'closed' ? '已平仓' : '持仓中',
    trade.entryPrice,
    trade.exitPrice ?? '',
    trade.entryNotional ?? '',
    trade.takeProfit ?? '',
    trade.quantity,
    trade.quantityUnit,
    trade.quoteCurrency,
    trade.initialStop,
    trade.fees,
    trade.slippage,
    EXECUTION_LABEL[trade.execution],
    trade.factNote,
    trade.decisionNote,
  ])
  return [header, ...lines].map((row) => row.map(csvCell).join(',')).join('\n')
}

export interface CsvTrade {
  symbol: string
  venueLabel: string
  direction: 'long' | 'short'
  strategyName: string
  versionLabel: string
  timeframe: string
  status: TradeStatus
  entryAt: string
  exitAt: string
  entryPrice: number
  exitPrice: number | null
  entryNotional: number | null
  takeProfit: number | null
  quantity: number
  quantityUnit: string
  quoteCurrency: string
  initialStop: number
  fees: number
  slippage: number
  execution: Execution
  factNote: string
  decisionNote: string
}

/**
 * Parses a CSV exported by this ledger, or a sheet with the same headers.
 * @param text Raw file text.
 * @throws When the header row is missing required columns.
 */
export function parseTradeCsv(text: string): CsvTrade[] {
  const rows = parseRows(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) return []
  const header = rows[0].map((cell) => cell.trim())
  const index = new Map(header.map((name, position) => [name, position]))
  const required = ['标的', '方向', '入场时间', '入场价格', '数量', '初始止损']
  const missing = required.filter((name) => !index.has(name))
  if (missing.length > 0) {
    throw new Error(`CSV 缺少列：${missing.join('、')}。请用本站导出的表头。`)
  }
  return rows.slice(1).filter((row) => row.some((cell) => cell.trim())).map((row) => {
    const cell = (name: string) => row[index.get(name) ?? -1]?.trim() ?? ''
    const direction = cell('方向') === '做空' ? 'short' : 'long'
    const status: TradeStatus = cell('状态') === '持仓中' ? 'open' : 'closed'
    const exitRaw = cell('出场价格')
    return {
      symbol: cell('标的'),
      venueLabel: cell('市场'),
      direction,
      strategyName: cell('策略'),
      versionLabel: cell('版本'),
      timeframe: cell('周期') || '1H',
      status,
      entryAt: cell('入场时间'),
      exitAt: cell('出场时间'),
      entryPrice: Number(cell('入场价格')),
      exitPrice: exitRaw ? Number(exitRaw) : null,
      entryNotional: optionalNumber(cell('入场金额')),
      takeProfit: optionalNumber(cell('止盈价格')),
      quantity: Number(cell('数量')),
      quantityUnit: cell('单位'),
      quoteCurrency: cell('计价') || 'USDT',
      initialStop: Number(cell('初始止损')),
      fees: Number(cell('手续费') || 0),
      slippage: Number(cell('滑点') || 0),
      execution: EXECUTION_BY_LABEL[cell('执行情况')] ?? 'as_planned',
      factNote: cell('入场原因') || cell('事实'),
      decisionNote: cell('出场原因') || cell('决策'),
    }
  })
}

/**
 * Reads an optional numeric CSV cell.
 * @param raw - Cell text. Blank cells stay null so older sheets still import.
 * @returns A finite number, or null when the cell is empty or not a number.
 */
function optionalNumber(raw: string): number | null {
  if (!raw) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

/** Resolves a strategy column against existing names. */
export function matchStrategy(name: string, strategies: Strategy[]): Strategy | null {
  const trimmed = name.trim()
  if (!trimmed) return null
  return strategies.find((strategy) => strategy.name === trimmed) ?? null
}

function csvCell(value: string | number): string {
  const text = String(value ?? '')
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function parseRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') {
      cell += char
    }
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
