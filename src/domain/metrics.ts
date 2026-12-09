import type { Direction, Trade } from './types'

/**
 * Planned reward divided by planned risk, using the prices chosen before entry.
 * A long target sits above entry and the stop below it; a short reverses both.
 * @param input - Direction plus entry, take-profit, and stop prices.
 * @returns The payoff ratio, or null when a price is missing or the stop is not on the losing side.
 */
export function rewardToRisk(input: {
  direction: Direction
  entryPrice: number
  takeProfit: number
  stopPrice: number
}): number | null {
  const { direction, entryPrice, takeProfit, stopPrice } = input
  if (![entryPrice, takeProfit, stopPrice].every((value) => Number.isFinite(value))) return null
  const risk = direction === 'long' ? entryPrice - stopPrice : stopPrice - entryPrice
  const reward = direction === 'long' ? takeProfit - entryPrice : entryPrice - takeProfit
  if (!(risk > 0) || !Number.isFinite(reward)) return null
  return reward / risk
}

/** Planned loss if the initial stop is hit, before fees. */
export function plannedLoss(input: {
  entryPrice: number
  initialStop: number
  quantity: number
}): number {
  if (!Number.isFinite(input.entryPrice) || !Number.isFinite(input.initialStop) || !Number.isFinite(input.quantity)) {
    return 0
  }
  return Math.abs(input.entryPrice - input.initialStop) * Math.abs(input.quantity)
}

/** Price difference times size. Long profits when price rises. */
export function grossPnl(trade: Pick<Trade, 'direction' | 'entryPrice' | 'exitPrice' | 'quantity'>): number | null {
  if (trade.exitPrice == null || !Number.isFinite(trade.exitPrice)) return null
  const diff = trade.direction === 'long' ? trade.exitPrice - trade.entryPrice : trade.entryPrice - trade.exitPrice
  return diff * trade.quantity
}

/** Gross result after fees and slippage. Null while the trade is still open. */
export function netPnl(trade: Pick<Trade, 'direction' | 'entryPrice' | 'exitPrice' | 'quantity' | 'fees' | 'slippage'>): number | null {
  const gross = grossPnl(trade)
  if (gross == null) return null
  return gross - trade.fees - trade.slippage
}

/**
 * Net result divided by the planned loss.
 * Returns null when the stop distance is zero, so a missing stop never becomes an infinite R.
 */
export function rMultiple(trade: Trade): number | null {
  const net = netPnl(trade)
  const risk = plannedLoss(trade)
  if (net == null || risk <= 0) return null
  return net / risk
}

export interface Range {
  start: number
  end: number
}

/** Closed trades whose exit falls inside the range, inclusive. */
export function closedInRange(trades: Trade[], range: Range): Trade[] {
  return trades.filter((trade) => {
    if (trade.status !== 'closed' || !trade.exitAt) return false
    const at = new Date(trade.exitAt).getTime()
    return at >= range.start && at <= range.end
  })
}

export interface Summary {
  net: number
  grossProfit: number
  grossLoss: number
  wins: number
  losses: number
  scratches: number
  winRate: number | null
  profitFactor: number | null
  tradeCount: number
}

/** Win rate ignores scratches. Profit factor is winning net divided by the absolute losing net. */
export function summarize(trades: Trade[]): Summary {
  let net = 0
  let grossProfit = 0
  let grossLoss = 0
  let wins = 0
  let losses = 0
  let scratches = 0
  for (const trade of trades) {
    const value = netPnl(trade)
    if (value == null) continue
    net += value
    if (value > 0) {
      wins += 1
      grossProfit += value
    } else if (value < 0) {
      losses += 1
      grossLoss += value
    } else {
      scratches += 1
    }
  }
  const decided = wins + losses
  return {
    net,
    grossProfit,
    grossLoss,
    wins,
    losses,
    scratches,
    winRate: decided === 0 ? null : wins / decided,
    profitFactor: grossLoss === 0 ? (grossProfit > 0 ? Infinity : null) : grossProfit / Math.abs(grossLoss),
    tradeCount: trades.length,
  }
}

export interface EquityPoint {
  at: number
  equity: number
  label: string
}

/**
 * Realized equity after each closed trade.
 * The first point is the starting equity, so an empty book still draws a flat line.
 */
export function equityCurve(startingEquity: number, trades: Trade[]): EquityPoint[] {
  const closed = trades
    .filter((trade) => trade.status === 'closed' && trade.exitAt && netPnl(trade) != null)
    .slice()
    .sort((a, b) => new Date(a.exitAt ?? 0).getTime() - new Date(b.exitAt ?? 0).getTime())
  const points: EquityPoint[] = [{ at: closed[0] ? new Date(closed[0].exitAt ?? 0).getTime() - 1 : Date.now(), equity: startingEquity, label: '起点' }]
  let equity = startingEquity
  for (const trade of closed) {
    equity += netPnl(trade) ?? 0
    points.push({
      at: new Date(trade.exitAt ?? 0).getTime(),
      equity,
      label: trade.symbol,
    })
  }
  return points
}

/** Largest peak-to-trough decline as a fraction of the peak. Zero when equity never falls. */
export function maxDrawdown(points: EquityPoint[]): number {
  let peak = points[0]?.equity ?? 0
  let worst = 0
  for (const point of points) {
    if (point.equity > peak) peak = point.equity
    if (peak > 0) {
      const drop = (peak - point.equity) / peak
      if (drop > worst) worst = drop
    }
  }
  return worst
}

/** Share of closed trades whose execution tag is exactly on plan. */
export function disciplineRate(trades: Trade[]): { rate: number | null; onPlan: number; total: number } {
  const closed = trades.filter((trade) => trade.status === 'closed')
  const onPlan = closed.filter((trade) => trade.execution === 'as_planned').length
  return {
    rate: closed.length === 0 ? null : onPlan / closed.length,
    onPlan,
    total: closed.length,
  }
}

/**
 * Equity available just before a fill: account starting equity plus earlier realized results
 * on that same account. Open trades do not change it.
 */
export function equityBefore(accountStarting: number, accountTrades: Trade[], entryAt: string, ignoreId?: string): number {
  const cutoff = new Date(entryAt).getTime()
  const prior = accountTrades
    .filter((trade) => trade.id !== ignoreId && trade.status === 'closed' && trade.exitAt)
    .filter((trade) => new Date(trade.exitAt ?? 0).getTime() <= cutoff)
  return accountStarting + prior.reduce((sum, trade) => sum + (netPnl(trade) ?? 0), 0)
}
