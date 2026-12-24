import { netPnl, summarize, equityCurve, maxDrawdown, disciplineRate } from './metrics'
import { wallToInstant } from './time'
import type { Account, DisciplineRule, Execution, Ledger, ResearchNote, Review, Strategy, StrategyVersion, Trade } from './types'
import { EMPTY_SETTINGS } from './types'

const CRYPTO = '00000000-0000-4000-8000-000000000001'
const STOCK = '00000000-0000-4000-8000-000000000002'
const TREND = '00000000-0000-4000-8000-000000000011'
const BREAKOUT = '00000000-0000-4000-8000-000000000012'
const MEAN = '00000000-0000-4000-8000-000000000013'

interface Piece {
  net: number
  strategyId: string
  version: string
  execution: Execution
  symbol: string
  phase?: 'opening'
  direction?: 'long' | 'short'
  entryAt?: string
  exitAt?: string
  entryPrice?: number
  exitPrice?: number
  quantity?: number
  quantityUnit?: string
  quoteCurrency?: string
  fees?: number
  initialStop?: number
  factNote?: string
  accountId?: string
}

/**
 * Builds the illustrated ledger from the reference screens.
 * Amounts are computed, then checked, so the cards cannot drift from the trades.
 * @throws When a bucket sum or the drawdown schedule cannot be satisfied.
 */
export function buildSampleLedger(now = '2026-12-08T08:00:00.000Z'): Ledger {
  const accounts: Account[] = [
    { id: CRYPTO, name: '加密货币 · 主账户', venue: '加密货币', baseCurrency: 'USDT', startingEquity: 100000 },
    { id: STOCK, name: '美股 · 主账户', venue: '美股', baseCurrency: 'USD', startingEquity: 0 },
  ]
  const strategies = buildStrategies(now)
  const versions = buildVersions(now)
  const notes: ResearchNote[] = [
    {
      id: crypto.randomUUID(),
      strategyId: TREND,
      title: '样本仍在积累',
      body: '盈利，不等于已经验证。\n趋势回踩在本期表现最佳，但仅有 20 笔样本。保持风险不变，继续观察不同市场环境下的稳定性。',
      createdAt: '2026-12-01T02:00:00.000Z',
    },
  ]
  const pieces = buildPieces()
  const trades = schedule(pieces)
  assertLedger(trades)
  const reviews = buildReviews(trades, now)
  const rules: DisciplineRule[] = [
    '单笔计划风险不超过当时账户权益的 0.50%。',
    '止损写在进场之前，进场后只允许按规则收紧。',
    '收盘确认前不加仓，也不提前摸价格。',
    '连续两笔偏离计划后，当天停止新开仓。',
  ].map((body, sortOrder) => ({ id: crypto.randomUUID(), body, sortOrder, active: true }))
  return {
    accounts,
    settings: { ...EMPTY_SETTINGS, traderName: '', riskCapPct: 0.5, defaultAccountId: CRYPTO },
    strategies,
    versions,
    notes,
    trades,
    reviews,
    attachments: [],
    rules,
    insights: [],
  }
}

function buildStrategies(now: string): Strategy[] {
  return [
    { id: TREND, name: '趋势回踩', status: 'active', summary: '趋势延续 / 回踩确认 / 1H', marketNote: '高流动性标的；1H 趋势向上，价格位于 EMA20 上方。', currentVersion: 'v1.3', createdAt: '2026-10-02T02:00:00.000Z', updatedAt: now, sortOrder: 0 },
    { id: BREAKOUT, name: '区间突破', status: 'active', summary: '波动扩张 / 突破确认 / 4H', marketNote: '区间收敛后波动扩张，等收盘突破再进。', currentVersion: 'v2.0', createdAt: '2026-09-12T02:00:00.000Z', updatedAt: now, sortOrder: 1 },
    { id: MEAN, name: '均值回归', status: 'watching', summary: '震荡行情 / 偏离回归 / 15m', marketNote: '只在明确的震荡日使用，趋势日不做。', currentVersion: 'v0.8', createdAt: '2026-08-20T02:00:00.000Z', updatedAt: now, sortOrder: 2 },
  ]
}

function buildVersions(now: string): StrategyVersion[] {
  return [
    {
      id: crypto.randomUUID(),
      strategyId: TREND,
      versionLabel: 'v1.3',
      changeNote: '新增收盘确认条件',
      createdAt: '2026-12-01T02:00:00.000Z',
      rules: [
        { title: '适用市场', body: '高流动性标的；1H 趋势向上，价格位于 EMA20 上方。' },
        { title: '入场条件', body: '回踩 EMA20 后收盘站回；成交量确认，不在盘中追价。' },
        { title: '止损与仓位', body: '止损设在回踩低点下方；单笔计划风险不超过账户权益 0.5%。' },
        { title: '退出与失效', body: '达到 2R 分批止盈；收盘跌破趋势结构时退出，禁止扩大止损。' },
      ],
    },
    {
      id: crypto.randomUUID(),
      strategyId: TREND,
      versionLabel: 'v1.2',
      changeNote: '允许盘中触碰均线后立即进场',
      createdAt: '2026-11-02T02:00:00.000Z',
      rules: [
        { title: '适用市场', body: '高流动性标的，1H 趋势向上。' },
        { title: '入场条件', body: '价格触碰 EMA20 即可尝试。' },
        { title: '止损与仓位', body: '止损在摆动低点下方，单笔风险 0.5%。' },
        { title: '退出与失效', body: '2R 减仓，跌破结构离场。' },
      ],
    },
    {
      id: crypto.randomUUID(),
      strategyId: BREAKOUT,
      versionLabel: 'v2.0',
      changeNote: '改为收盘突破，取消影线触发',
      createdAt: now,
      rules: [
        { title: '适用市场', body: '4H 区间至少整理 8 根 K 线。' },
        { title: '入场条件', body: '收盘价站上区间上沿，下一根不收回。' },
        { title: '止损与仓位', body: '止损放在区间中轴外侧，风险仍受 0.5% 约束。' },
        { title: '退出与失效', body: '收盘跌回区间内则认定突破失败。' },
      ],
    },
    {
      id: crypto.randomUUID(),
      strategyId: MEAN,
      versionLabel: 'v0.8',
      changeNote: '观察中，不增加风险',
      createdAt: now,
      rules: [
        { title: '适用市场', body: '15m 震荡，价格反复穿越均线。' },
        { title: '入场条件', body: '偏离均线 1.5 倍近期波幅后出现反向收盘。' },
        { title: '止损与仓位', body: '止损在偏离极端之外，仓位减半。' },
        { title: '退出与失效', body: '回到均线即止盈。趋势日出现则停止使用。' },
      ],
    },
  ]
}

function buildPieces(): Piece[] {
  const trendWins = splitSum(8701.1, 11, 3)
  const trendLosses = splitSum(2861.69, 2, 5)
  const breakWins = splitSum(5025.95, 8, 7)
  const breakLosses = splitSum(2327.07, 6, 9)
  const meanWins = splitSum(990, 6, 11)
  const pieces: Piece[] = [
    knownTrendWin(),
    knownNvda(),
    knownTrendEarly(),
    opening(-420, TREND, 'v1.3', 'early_entry', 'ETH/USDT'),
    opening(-295.2, TREND, 'v1.3', 'early_entry', 'BTC/USDT'),
    opening(-469.61, TREND, 'v1.3', 'as_planned', 'BTC/USDT'),
    opening(-80, TREND, 'v1.3', 'as_planned', 'ETH/USDT'),
    ...trendLosses.map((net) => piece(-net, TREND, 'v1.3', 'as_planned', 'BTC/USDT')),
    ...trendWins.map((net, index) => piece(net, TREND, 'v1.3', 'as_planned', index % 2 ? 'ETH/USDT' : 'BTC/USDT')),
    knownEthShort(),
    knownSolLong(),
    knownBtcShort(),
    opening(-380, BREAKOUT, 'v2.0', 'size_off', 'SOL/USDT'),
    ...breakLosses.map((net) => piece(-net, BREAKOUT, 'v2.0', 'as_planned', 'ETH/USDT')),
    ...breakWins.map((net) => piece(net, BREAKOUT, 'v2.0', 'as_planned', 'SOL/USDT')),
    knownMeanStop(),
    knownSolMean(),
    opening(-1155.19, MEAN, 'v0.8', 'as_planned', 'ETH/USDT'),
    opening(-400, MEAN, 'v0.8', 'late_exit', 'SOL/USDT'),
    ...meanWins.map((net) => piece(net, MEAN, 'v0.8', 'as_planned', 'SOL/USDT')),
  ]
  return pieces
}

function schedule(pieces: Piece[]): Trade[] {
  const openingOrder = [-420, -295.2, -1155.19, -380, -400, -469.61, -80]
  const opening = openingOrder.map((net) => {
    const found = pieces.find((item) => item.phase === 'opening' && item.net === net)
    if (!found) throw new Error(`缺少开局亏损 ${net}`)
    return found
  })
  const middle = pieces.filter((item) => !item.exitAt && item.phase !== 'opening')
  const known = pieces.filter((item) => item.exitAt)
  const openingWalls = ['2026-11-09T10:15', '2026-11-09T14:40', '2026-11-10T09:50', '2026-11-10T15:20', '2026-11-11T10:05', '2026-11-11T13:30', '2026-11-11T16:45']
  const openingTrades = opening.map((item, index) => materialize(item, { entryAt: wallToInstant(openingWalls[index]), exitAt: wallToInstant(shiftMinutes(openingWalls[index], 90)) }))
  let equity = 100000 + opening.reduce((sum, item) => sum + item.net, 0)
  let peak = 100000
  const wins = middle.filter((item) => item.net > 0)
  const losses = middle.filter((item) => item.net < 0).sort((a, b) => b.net - a.net)
  const ordered: Piece[] = []
  while (wins.length || losses.length) {
    const floor = Math.max(96800, peak * 0.968)
    const loss = losses[0]
    if (loss && equity + loss.net >= floor - 0.02) {
      losses.shift()
      equity += loss.net
      ordered.push(loss)
    } else if (wins.length) {
      const win = wins.shift()
      if (!win) break
      equity += win.net
      if (equity > peak) peak = equity
      ordered.push(win)
    } else {
      throw new Error(`剩余亏损放不进回撤约束，权益 ${equity.toFixed(2)}，下一笔 ${loss?.net}`)
    }
  }
  const start = Date.parse('2026-11-12T01:30:00.000Z')
  const end = Date.parse('2026-12-04T08:00:00.000Z')
  const middleTrades = ordered.map((item, index) => {
    const at = start + ((end - start) * index) / Math.max(ordered.length - 1, 1)
    const exitAt = new Date(at).toISOString()
    const entryAt = new Date(at - 90 * 60 * 1000).toISOString()
    return materialize(item, { entryAt, exitAt })
  })
  const knownTrades = known
    .slice()
    .sort((a, b) => Date.parse(a.exitAt ?? '') - Date.parse(b.exitAt ?? ''))
    .map((item) => materialize(item, {}))
  for (const trade of knownTrades) {
    equity += trade.netCarry
    if (equity > peak) peak = equity
    const floor = peak * 0.968
    if (equity < floor - 0.05 || equity < 96799) {
      throw new Error(`十二月样本打破回撤，权益 ${equity.toFixed(2)}，峰值 ${peak.toFixed(2)}`)
    }
  }
  return [...openingTrades, ...middleTrades, ...knownTrades].map(({ netCarry: _net, ...trade }) => trade)
}

function assertLedger(trades: Trade[]): void {
  const byStrategy = (id: string) => summarize(trades.filter((trade) => trade.strategyId === id && trade.status === 'closed'))
  const trend = byStrategy(TREND)
  const breakout = byStrategy(BREAKOUT)
  const mean = byStrategy(MEAN)
  assertClose(trend.net, 4820, '趋势净额')
  assertClose(breakout.net, 2680, '突破净额')
  assertClose(mean.net, -660, '均值净额')
  if (trend.wins !== 13 || trend.losses !== 7) throw new Error(`趋势胜负 ${trend.wins}/${trend.losses}`)
  if (breakout.wins !== 11 || breakout.losses !== 7) throw new Error(`突破胜负 ${breakout.wins}/${breakout.losses}`)
  if (mean.wins !== 6 || mean.losses !== 4) throw new Error(`均值胜负 ${mean.wins}/${mean.losses}`)
  const all = summarize(trades)
  assertClose(all.net, 6840, '总净额')
  const curve = equityCurve(100000, trades)
  const dd = maxDrawdown(curve)
  if (dd > 0.0321) throw new Error(`回撤 ${(dd * 100).toFixed(2)}% 超过 3.21%`)
  const discipline = disciplineRate(trades)
  if (discipline.onPlan !== 42 || discipline.total !== 48) throw new Error(`纪律 ${discipline.onPlan}/${discipline.total}`)
  const early = trades.filter((trade) => trade.execution === 'early_entry')
  assertClose(early.reduce((sum, trade) => sum + (netPnl(trade) ?? 0), 0), -780, '提前入场')
}

function buildReviews(trades: Trade[], now: string): Review[] {
  const pending = new Set(
    trades
      .slice()
      .sort((a, b) => Date.parse(b.exitAt ?? '') - Date.parse(a.exitAt ?? ''))
      .slice(0, 4)
      .map((trade) => trade.id),
  )
  return trades.filter((trade) => !pending.has(trade.id)).map((trade) => ({
    id: crypto.randomUUID(),
    tradeId: trade.id,
    facts: trade.factNote || '按记录的价格、数量和止损还原，没有改写成交。',
    decision: trade.execution === 'as_planned' ? '进场和出场都落在当时版本的规则里。' : '执行偏离了当时写下来的条件。',
    lesson: trade.execution === 'early_entry' ? '收盘确认之前进场，这笔不计入规则样本。' : '结果单独看，规则是否保留要等样本再累积。',
    nextAction: trade.execution === 'as_planned' ? '继续按当前版本执行。' : '下一笔等待收盘确认后再执行。',
    createdAt: trade.exitAt ?? now,
    updatedAt: now,
  }))
}

function piece(net: number, strategyId: string, version: string, execution: Execution, symbol: string): Piece {
  return { net, strategyId, version, execution, symbol }
}

function opening(net: number, strategyId: string, version: string, execution: Execution, symbol: string): Piece {
  return { ...piece(net, strategyId, version, execution, symbol), phase: 'opening' }
}

function knownTrendWin(): Piece {
  return {
    net: 275.2,
    strategyId: TREND,
    version: 'v1.3',
    execution: 'as_planned',
    symbol: 'BTC/USDT',
    direction: 'long',
    entryAt: wallToInstant('2026-12-08T14:32'),
    exitAt: wallToInstant('2026-12-08T16:05'),
    entryPrice: 95400,
    exitPrice: 98250,
    quantity: 0.1,
    quantityUnit: 'BTC',
    quoteCurrency: 'USDT',
    fees: 9.8,
    initialStop: 93975,
    factNote: '回踩 EMA20 后收盘站回，按 v1.3 进场。出场在 2R 附近。',
  }
}

function knownNvda(): Piece {
  return fixed({
    net: 35,
    strategyId: TREND,
    version: 'v1.3',
    execution: 'as_planned',
    symbol: 'NVDA/USD',
    direction: 'long',
    entryAt: wallToInstant('2026-12-07T10:15'),
    exitAt: wallToInstant('2026-12-07T15:40'),
    entryPrice: 139.2,
    exitPrice: 142.8,
    quantity: 10,
    quantityUnit: '股',
    quoteCurrency: 'USD',
    fees: 1,
    accountId: STOCK,
    initialStop: 136.4,
  })
}

function knownTrendEarly(): Piece {
  return fixed({
    net: -64.8,
    strategyId: TREND,
    version: 'v1.3',
    execution: 'early_entry',
    symbol: 'BTC/USDT',
    direction: 'long',
    entryAt: wallToInstant('2026-12-08T09:45'),
    exitAt: wallToInstant('2026-12-08T11:05'),
    entryPrice: 96000,
    exitPrice: 94800,
    quantity: 0.05,
    quantityUnit: 'BTC',
    fees: 4.8,
    initialStop: 94800,
    factNote: '收盘确认前就进场，随后价格没有站回。',
  })
}

function knownEthShort(): Piece {
  return fixed({
    net: 113,
    strategyId: BREAKOUT,
    version: 'v2.0',
    execution: 'as_planned',
    symbol: 'ETH/USDT',
    direction: 'short',
    entryAt: wallToInstant('2026-12-08T11:10'),
    exitAt: wallToInstant('2026-12-08T13:20'),
    entryPrice: 3520,
    exitPrice: 3460,
    quantity: 2,
    quantityUnit: 'ETH',
    fees: 7,
    initialStop: 3560,
  })
}

function knownSolLong(): Piece {
  return fixed({
    net: 119.8,
    strategyId: BREAKOUT,
    version: 'v2.0',
    execution: 'as_planned',
    symbol: 'SOL/USDT',
    direction: 'long',
    entryAt: wallToInstant('2026-12-07T16:20'),
    exitAt: wallToInstant('2026-12-07T21:10'),
    entryPrice: 206.4,
    exitPrice: 218.8,
    quantity: 10,
    quantityUnit: 'SOL',
    fees: 4.2,
    initialStop: 201.2,
  })
}

function knownBtcShort(): Piece {
  return fixed({
    net: 128.32,
    strategyId: BREAKOUT,
    version: 'v2.0',
    execution: 'as_planned',
    symbol: 'BTC/USDT',
    direction: 'short',
    entryAt: wallToInstant('2026-12-06T13:05'),
    exitAt: wallToInstant('2026-12-06T18:10'),
    entryPrice: 96800,
    exitPrice: 95100,
    quantity: 0.08,
    quantityUnit: 'BTC',
    fees: 7.68,
    initialStop: 97800,
  })
}

function knownMeanStop(): Piece {
  return fixed({
    net: -63.45,
    strategyId: MEAN,
    version: 'v0.8',
    execution: 'moved_stop',
    symbol: 'ETH/USDT',
    direction: 'long',
    entryAt: wallToInstant('2026-12-06T18:40'),
    exitAt: wallToInstant('2026-12-06T20:15'),
    entryPrice: 3480,
    exitPrice: 3420,
    quantity: 1,
    quantityUnit: 'ETH',
    fees: 3.45,
    initialStop: 3440,
    factNote: '亏损扩大后下移了止损，超出 v0.8 允许的范围。',
  })
}

function knownSolMean(): Piece {
  return fixed({
    net: -31.36,
    strategyId: MEAN,
    version: 'v0.8',
    execution: 'as_planned',
    symbol: 'SOL/USDT',
    direction: 'long',
    entryAt: wallToInstant('2026-12-05T15:50'),
    exitAt: wallToInstant('2026-12-05T17:40'),
    entryPrice: 211.5,
    exitPrice: 208,
    quantity: 8,
    quantityUnit: 'SOL',
    fees: 3.36,
    initialStop: 207.2,
  })
}

function fixed(item: Piece): Piece {
  return item
}

function materialize(item: Piece, times: { entryAt?: string; exitAt?: string }): Trade & { netCarry: number } {
  const spec = instrument(item.symbol)
  const quantity = item.quantity ?? spec.quantity
  const fees = item.fees ?? 0
  const entryPrice = item.entryPrice ?? spec.entry
  const direction = item.direction ?? 'long'
  const gross = item.net + fees
  const exitPrice = item.exitPrice ?? roundPrice(direction === 'long' ? entryPrice + gross / quantity : entryPrice - gross / quantity)
  const entryAt = times.entryAt ?? item.entryAt ?? ''
  const exitAt = times.exitAt ?? item.exitAt ?? ''
  const stopDistance = Math.max(entryPrice * 0.012, 0.01)
  const initialStop = item.initialStop ?? roundPrice(direction === 'long' ? entryPrice - stopDistance : entryPrice + stopDistance)
  const trade: Trade & { netCarry: number } = {
    id: crypto.randomUUID(),
    accountId: item.accountId ?? (item.symbol.endsWith('/USD') ? STOCK : CRYPTO),
    strategyId: item.strategyId,
    versionLabel: item.version,
    symbol: item.symbol,
    venueLabel: item.symbol.endsWith('/USD') ? '美股' : '加密货币',
    direction,
    status: 'closed',
    timeframe: item.strategyId === MEAN ? '15m' : item.strategyId === BREAKOUT ? '4H' : '1H',
    entryAt,
    exitAt,
    entryPrice,
    exitPrice,
    quantity,
    quantityUnit: item.quantityUnit ?? spec.unit,
    quoteCurrency: item.quoteCurrency ?? spec.currency,
    entryNotional: null,
    leverage: null,
    takeProfit: null,
    takeProfitRule: '',
    stopRule: '',
    initialStop,
    fees,
    slippage: 0,
    execution: item.execution,
    factNote: item.factNote ?? '',
    decisionNote: '',
    createdAt: entryAt,
    updatedAt: exitAt,
    netCarry: item.net,
  }
  const actual = netPnl(trade)
  if (actual == null || Math.abs(actual - item.net) > 0.05) {
    throw new Error(`${item.symbol} 净额 ${actual}，目标 ${item.net}`)
  }
  return trade
}

function instrument(symbol: string): { entry: number; quantity: number; unit: string; currency: string } {
  if (symbol === 'ETH/USDT') return { entry: 3480, quantity: 1.5, unit: 'ETH', currency: 'USDT' }
  if (symbol === 'SOL/USDT') return { entry: 210, quantity: 25, unit: 'SOL', currency: 'USDT' }
  if (symbol === 'NVDA/USD') return { entry: 140, quantity: 10, unit: '股', currency: 'USD' }
  return { entry: 96000, quantity: 0.08, unit: 'BTC', currency: 'USDT' }
}

function splitSum(total: number, count: number, salt: number): number[] {
  const weights = Array.from({ length: count }, (_, index) => 0.75 + ((salt * (index + 2) * 13) % 40) / 100)
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0)
  const values = weights.map((weight) => Math.round(((total * weight) / weightSum) * 100) / 100)
  const drift = Math.round((total - values.reduce((sum, value) => sum + value, 0)) * 100) / 100
  values[values.length - 1] = Math.round((values[values.length - 1] + drift) * 100) / 100
  return values
}

function assertClose(actual: number, expected: number, label: string): void {
  if (Math.abs(actual - expected) > 0.08) throw new Error(`${label} ${actual.toFixed(2)} ≠ ${expected}`)
}

function roundPrice(value: number): number {
  return Math.round(value * 1e8) / 1e8
}

function shiftMinutes(wall: string, minutes: number): string {
  const [date, time] = wall.split('T')
  const [hour, minute] = time.split(':').map(Number)
  const total = hour * 60 + minute + minutes
  const nextHour = Math.floor(total / 60)
  const nextMinute = total % 60
  return `${date}T${String(nextHour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`
}
