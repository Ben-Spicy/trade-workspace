'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { SearchIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DeskLoading, EmptyCard, PageHead, RecordLink, StatCard } from '@/components/shell'
import { formatLevel, formatMoney, formatPrice } from '@/domain/format'
import { netPnl, summarize } from '@/domain/metrics'
import { formatStamp } from '@/domain/time'
import { EXECUTION_LABEL, type Trade } from '@/domain/types'
import { useDesk } from '@/state/desk'

type SortKey = 'time' | 'symbol' | 'pnl'

/** Closed and open trades, filterable, with the result computed beside each row. */
export function TradesPage() {
  const { ledger, ready } = useDesk()
  const [query, setQuery] = useState('')
  const [strategyId, setStrategyId] = useState('all')
  const [direction, setDirection] = useState('all')
  const [execution, setExecution] = useState('all')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'time', dir: 'desc' })
  const [page, setPage] = useState(0)
  const pageSize = 8
  const closed = ledger.trades.filter((trade) => trade.status === 'closed')
  const summary = summarize(closed)
  const cost = closed.reduce((sum, trade) => sum + trade.fees + trade.slippage, 0)

  const rows = useMemo(() => {
    const filtered = ledger.trades.filter((trade) => {
      const haystack = `${trade.symbol} ${trade.id}`.toLowerCase()
      if (query && !haystack.includes(query.trim().toLowerCase())) return false
      if (strategyId !== 'all' && trade.strategyId !== strategyId) return false
      if (direction !== 'all' && trade.direction !== direction) return false
      if (execution !== 'all' && trade.execution !== execution) return false
      return true
    })
    return filtered.slice().sort((a, b) => compare(a, b, sort.key) * (sort.dir === 'asc' ? 1 : -1))
  }, [direction, execution, ledger.trades, query, sort.dir, sort.key, strategyId])

  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const safePage = Math.min(page, pages - 1)
  const visible = rows.slice(safePage * pageSize, safePage * pageSize + pageSize)

  function toggleSort(key: SortKey) {
    setSort((current) => current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'symbol' ? 'asc' : 'desc' })
    setPage(0)
  }

  if (!ready) return <DeskLoading />

  return (
    <>
      <PageHead
        title="交易记录"
        lede="记录每一次决策。收益、成本与执行情况，都有据可查。"
        actions={<RecordLink />}
      />
      <section className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="已平仓汇总">
        <StatCard label="已平仓交易" value={`${closed.length} 笔`} />
        <StatCard label="净盈亏" value={formatMoney(summary.net)} tone={summary.net} />
        <StatCard label="盈利 / 亏损" value={`${summary.wins} / ${summary.losses}`} />
        <StatCard label="交易成本" value={formatLevel(cost)} />
      </section>
      <search className="mb-4 flex flex-wrap items-center gap-3">
        <InputGroup className="w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="搜索标的或编号"
            placeholder="搜索标的、交易编号…"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(0) }}
          />
        </InputGroup>
        <FilterSelect label="策略" value={strategyId} onChange={(value) => { setStrategyId(value); setPage(0) }} options={[{ id: 'all', label: '全部策略' }, ...ledger.strategies.map((strategy) => ({ id: strategy.id, label: strategy.name }))]} />
        <FilterSelect label="方向" value={direction} onChange={(value) => { setDirection(value); setPage(0) }} options={[{ id: 'all', label: '全部方向' }, { id: 'long', label: '做多' }, { id: 'short', label: '做空' }]} />
        <FilterSelect label="执行情况" value={execution} onChange={(value) => { setExecution(value); setPage(0) }} options={[{ id: 'all', label: '执行情况' }, ...Object.entries(EXECUTION_LABEL).map(([id, label]) => ({ id, label }))]} />
      </search>
      {rows.length === 0 ? (
        <EmptyCard title="没有符合条件的交易" body="换一组筛选，或记入下一笔成交。" />
      ) : (
        <Table aria-label={`交易记录，共 ${rows.length} 笔`}>
          <TableHeader>
            <TableRow>
              <TableHead><SortButton label="交易时间" active={sort.key === 'time'} dir={sort.dir} onPress={() => toggleSort('time')} /></TableHead>
              <TableHead><SortButton label="标的 / 市场" active={sort.key === 'symbol'} dir={sort.dir} onPress={() => toggleSort('symbol')} /></TableHead>
              <TableHead>关联策略</TableHead>
              <TableHead>方向</TableHead>
              <TableHead>入场价格</TableHead>
              <TableHead>出场价格</TableHead>
              <TableHead><SortButton label="净盈亏" active={sort.key === 'pnl'} dir={sort.dir} onPress={() => toggleSort('pnl')} /></TableHead>
              <TableHead>执行情况</TableHead>
              <TableHead>状态</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((trade) => <TradeRow key={trade.id} trade={trade} strategy={ledger.strategies.find((item) => item.id === trade.strategyId)?.name ?? '—'} zone={ledger.settings.timezone} />)}
          </TableBody>
        </Table>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">显示 {rows.length === 0 ? 0 : safePage * pageSize + 1}–{Math.min(rows.length, (safePage + 1) * pageSize)} 笔，共 {rows.length} 笔</p>
        <Pagination className="mx-0 w-auto">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                text="上一页"
                href="#previous"
                aria-disabled={safePage === 0}
                className={safePage === 0 ? 'pointer-events-none opacity-50' : undefined}
                onClick={(event) => { event.preventDefault(); if (safePage > 0) setPage(safePage - 1) }}
              />
            </PaginationItem>
            {Array.from({ length: pages }, (_, index) => index + 1).map((pageNumber) => (
              <PaginationItem key={pageNumber}>
                <PaginationLink
                  href={`#page-${pageNumber}`}
                  isActive={pageNumber === safePage + 1}
                  onClick={(event) => { event.preventDefault(); setPage(pageNumber - 1) }}
                >
                  {pageNumber}
                </PaginationLink>
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                text="下一页"
                href="#next"
                aria-disabled={safePage >= pages - 1}
                className={safePage >= pages - 1 ? 'pointer-events-none opacity-50' : undefined}
                onClick={(event) => { event.preventDefault(); if (safePage < pages - 1) setPage(safePage + 1) }}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    </>
  )
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { id: string; label: string }[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function SortButton({ label, active, dir, onPress }: { label: string; active: boolean; dir: 'asc' | 'desc'; onPress: () => void }) {
  return (
    <Button size="sm" variant="ghost" onClick={onPress}>
      {label}{active ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}
    </Button>
  )
}

function TradeRow({ trade, strategy, zone }: { trade: Trade; strategy: string; zone: string }) {
  const result = netPnl(trade)
  return (
    <TableRow>
      <TableCell>{formatStamp(trade.entryAt, zone)}</TableCell>
      <TableCell>
        <Link href={`/trades/${trade.id}`} className="font-medium underline-offset-4 hover:underline">{trade.symbol}</Link>
        <span className="block text-muted-foreground">{trade.venueLabel}</span>
      </TableCell>
      <TableCell>{strategy}{trade.versionLabel ? ` · ${trade.versionLabel}` : ''}</TableCell>
      <TableCell className={trade.direction === 'long' ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{trade.direction === 'long' ? '做多' : '做空'}</TableCell>
      <TableCell>{formatPrice(trade.entryPrice)}</TableCell>
      <TableCell>{trade.exitPrice == null ? '—' : formatPrice(trade.exitPrice)}</TableCell>
      <TableCell className={result == null ? '' : result >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{result == null ? '—' : formatMoney(result, trade.quoteCurrency)}</TableCell>
      <TableCell><Badge variant={trade.execution === 'as_planned' ? 'secondary' : 'destructive'}>{EXECUTION_LABEL[trade.execution]}</Badge></TableCell>
      <TableCell>{trade.status === 'closed' ? '已平仓' : '持仓中'}</TableCell>
    </TableRow>
  )
}

function compare(a: Trade, b: Trade, key: SortKey): number {
  if (key === 'symbol') return a.symbol.localeCompare(b.symbol, 'zh')
  if (key === 'pnl') return (netPnl(a) ?? 0) - (netPnl(b) ?? 0)
  return Date.parse(a.entryAt) - Date.parse(b.entryAt)
}
