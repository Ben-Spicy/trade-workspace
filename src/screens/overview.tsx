'use client'

import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DeskLoading, PageHead, RecordLink, StatCard } from '@/components/shell'
import { formatLevel, formatMoney, formatPercent } from '@/domain/format'
import { closedInRange, equityCurve, maxDrawdown, summarize } from '@/domain/metrics'
import { formatDay, formatStamp, presetRanges } from '@/domain/time'
import type { Trade } from '@/domain/types'
import { useDesk } from '@/state/desk'

const chartConfig = {
  equity: { label: '权益', color: 'var(--chart-2)' },
} satisfies ChartConfig

/** The desk's first screen: what the closed trades actually did. */
export function OverviewPage() {
  const { ledger, ready } = useDesk()
  const ranges = useMemo(() => presetRanges(new Date(), ledger.settings.timezone), [ledger.settings.timezone])
  const [rangeId, setRangeId] = useState(ranges[0]?.id ?? '30d')
  const [strategyId, setStrategyId] = useState('all')
  const range = ranges.find((item) => item.id === rangeId) ?? ranges[0]
  const starting = ledger.accounts.reduce((sum, account) => sum + account.startingEquity, 0)
  const filtered = useMemo(() => {
    if (!range) return []
    return closedInRange(ledger.trades, range).filter((trade) => strategyId === 'all' || trade.strategyId === strategyId)
  }, [ledger.trades, range, strategyId])
  const summary = summarize(filtered)
  const curve = useMemo(() => windowCurve(ledger.trades.filter((trade) => strategyId === 'all' || trade.strategyId === strategyId), starting, range), [ledger.trades, range, starting, strategyId])
  const drawdown = maxDrawdown(curve)
  const endEquity = curve[curve.length - 1]?.equity ?? starting
  const change = starting === 0 ? null : (endEquity - starting) / starting
  const chartData = curve.map((point) => ({ label: formatDay(point.at), equity: point.equity }))

  if (!ready) return <DeskLoading />

  return (
    <>
      <PageHead
        title="交易总览"
        lede="看见真实表现，把注意力放在可重复的优势上。"
        actions={<RecordLink />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={rangeId} onValueChange={(next) => {
          if (next === '30d' || next === 'month' || next === 'year') setRangeId(next)
        }}>
          <TabsList aria-label="时间范围">
            {ranges.map((item) => (
              <TabsTrigger key={item.id} value={item.id}>{item.label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <p className="text-sm text-muted-foreground">{range ? `${formatStamp(new Date(range.start).toISOString(), ledger.settings.timezone).slice(0, 10)} – ${formatStamp(new Date(range.end).toISOString(), ledger.settings.timezone).slice(0, 10)}` : ''}</p>
        <Select value={strategyId} onValueChange={setStrategyId}>
          <SelectTrigger aria-label="策略" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部策略</SelectItem>
            {ledger.strategies.map((strategy) => (
              <SelectItem key={strategy.id} value={strategy.id}>{strategy.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {filtered.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>这个范围里还没有已平仓的成交</EmptyTitle>
            <EmptyDescription>{outsideRangeNote(ledger.trades, range, strategyId, ledger.settings.timezone) ?? '记一笔完整交易后，这里会计算净盈亏、回撤和纪律执行率。'}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <section className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="区间结果">
            <StatCard label="净盈亏" value={formatMoney(summary.net)} hint="已扣除手续费与滑点" tone={summary.net} />
            <StatCard label="胜率" value={formatPercent(summary.winRate)} hint={`${summary.wins} 盈利 / ${summary.losses} 亏损`} />
            <StatCard label="盈利因子" value={summary.profitFactor == null ? '—' : summary.profitFactor === Infinity ? '∞' : summary.profitFactor.toFixed(2)} hint="总盈利 ÷ 总亏损绝对值" />
            <StatCard label="最大回撤" value={drawdown === 0 ? '0.00%' : `-${(drawdown * 100).toFixed(2)}%`} hint="区间净值峰值回撤" tone={-1} />
          </section>
          <Card>
            <CardHeader>
              <CardTitle>资金曲线</CardTitle>
              <CardDescription>已实现权益</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p className="text-2xl font-semibold">
                {formatLevel(endEquity)}{' '}
                {change == null ? null : <span className={change >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{change > 0 ? '+' : ''}{formatPercent(change, 2)}</span>}
              </p>
              <p className="text-sm text-muted-foreground">期初 {formatLevel(starting)}</p>
              <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
                <AreaChart data={chartData} accessibilityLayer>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={24} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area dataKey="equity" type="monotone" fill="var(--color-equity)" stroke="var(--color-equity)" fillOpacity={0.2} />
                </AreaChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}

/**
 * Explains an empty overview when a close exists but its exit sits outside the selected window.
 * @param trades - Every trade in the ledger.
 * @param range - The selected window, if one is available.
 * @param strategyId - `all` or one strategy id.
 * @param zone - Zone used to print the exit time.
 * @returns A sentence naming the nearest outside close, or null when nothing is closed.
 */
function outsideRangeNote(trades: Trade[], range: { start: number; end: number } | undefined, strategyId: string, zone: string): string | null {
  if (!range) return null
  const outside = trades
    .filter((trade) => trade.status === 'closed' && trade.exitAt && (strategyId === 'all' || trade.strategyId === strategyId))
    .filter((trade) => {
      const at = new Date(trade.exitAt ?? 0).getTime()
      return at < range.start || at > range.end
    })
    .sort((a, b) => Date.parse(a.exitAt ?? '') - Date.parse(b.exitAt ?? ''))
  const next = outside[0]
  if (!next?.exitAt) return null
  return `${next.symbol} 的出场时间是 ${formatStamp(next.exitAt, zone)}，不在这个时间范围内。`
}

function windowCurve(trades: Trade[], starting: number, range: { start: number; end: number } | undefined) {
  const curve = equityCurve(starting, trades)
  if (!range) return curve
  const inside = curve.filter((point) => point.at >= range.start && point.at <= range.end)
  const before = [...curve].reverse().find((point) => point.at < range.start)
  const anchor = before ?? { at: range.start, equity: starting, label: '起点' }
  return [{ ...anchor, at: Math.max(anchor.at, range.start) }, ...inside.filter((point) => point.at !== anchor.at)]
}
