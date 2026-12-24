'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { SearchIcon, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, DeskLoading, EmptyCard, PageHead, RecordLink, StatCard } from '@/components/shell'
import { formatLevel, formatMoney, formatPrice } from '@/domain/format'
import { netPnl, summarize } from '@/domain/metrics'
import { formatStamp } from '@/domain/time'
import type { Trade } from '@/domain/types'
import { useDesk } from '@/state/desk'

type SortKey = 'time' | 'symbol' | 'pnl'

/** Closed and open trades, filterable, with the result computed beside each row. */
export function TradesPage() {
  const { ledger, ready, pending, saveTrade, deleteTrade } = useDesk()
  const [removing, setRemoving] = useState<Trade | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [strategyId, setStrategyId] = useState('all')
  const [direction, setDirection] = useState('all')
  const [exitFilter, setExitFilter] = useState<'all' | ExitKind>('all')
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
      if (exitFilter !== 'all' && exitKind(trade) !== exitFilter) return false
      return true
    })
    return filtered.slice().sort((a, b) => compare(a, b, sort.key) * (sort.dir === 'asc' ? 1 : -1))
  }, [direction, exitFilter, ledger.trades, query, sort.dir, sort.key, strategyId])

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
        <FilterSelect label="出场状态" value={exitFilter} onChange={(value) => { setExitFilter(value as 'all' | ExitKind); setPage(0) }} options={[{ id: 'all', label: '出场状态' }, { id: 'target', label: '止盈出场' }, { id: 'stop', label: '止损出场' }]} />
      </search>
      {rows.length === 0 ? (
        <EmptyCard title="没有符合条件的交易" body="换一组筛选，或记入下一笔成交。" />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <Table className="text-left [&_td]:text-left [&_th]:text-left" aria-label={`交易记录，共 ${rows.length} 笔`}>
          <TableHeader>
            <TableRow>
              <TableHead><SortButton label="交易时间" active={sort.key === 'time'} dir={sort.dir} onPress={() => toggleSort('time')} /></TableHead>
              <TableHead><SortButton label="标的" active={sort.key === 'symbol'} dir={sort.dir} onPress={() => toggleSort('symbol')} /></TableHead>
              <TableHead>关联策略</TableHead>
              <TableHead>方向/杠杆</TableHead>
              <TableHead>入场价格</TableHead>
              <TableHead>出场价格</TableHead>
              <TableHead>出场状态</TableHead>
              <TableHead><SortButton label="净盈亏" active={sort.key === 'pnl'} dir={sort.dir} onPress={() => toggleSort('pnl')} /></TableHead>
              <TableHead>状态</TableHead>
              <TableHead>备注</TableHead>
              <TableHead>操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((trade) => (
              <TradeRow
                key={trade.id}
                trade={trade}
                strategy={ledger.strategies.find((item) => item.id === trade.strategyId)?.name ?? '—'}
                zone={ledger.settings.timezone}
                pending={pending}
                onSaveNote={(next, done) => saveTrade({ ...next, updatedAt: new Date().toISOString() }, undefined, done)}
                onDelete={() => {
                  setRemoving(trade)
                  setConfirmOpen(true)
                }}
              />
            ))}
          </TableBody>
          </Table>
        </Card>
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
      <ConfirmDialog
        open={confirmOpen}
        title="删除这笔交易？"
        body={`「${removing?.symbol ?? ''}」会从账本里去掉，成交、复盘和附件一起删除。`}
        confirmLabel="删除"
        onResult={(confirmed) => {
          const id = removing?.id
          setConfirmOpen(false)
          if (confirmed && id) void deleteTrade(id)
        }}
      />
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
    <Button size="sm" variant="ghost" className="justify-start px-0" onClick={onPress}>
      {label}{active ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}
    </Button>
  )
}

function TradeRow({ trade, strategy, zone, pending, onSaveNote, onDelete }: { trade: Trade; strategy: string; zone: string; pending: boolean; onSaveNote: (trade: Trade, done: string) => Promise<void>; onDelete: () => void }) {
  const result = netPnl(trade)
  return (
    <TableRow>
      <TableCell>{formatStamp(trade.entryAt, zone)}</TableCell>
      <TableCell>
        <Link href={`/trades/${trade.id}`} className="font-medium underline-offset-4 hover:underline">{trade.symbol}</Link>
      </TableCell>
      <TableCell>{strategy}</TableCell>
      <TableCell>
        <Badge variant={trade.direction === 'long' ? 'outline' : 'destructive'} className={trade.direction === 'long' ? 'border-emerald-600/30 text-emerald-600 dark:text-emerald-400' : undefined}>
          {sideLabel(trade)}
        </Badge>
      </TableCell>
      <TableCell>{formatPrice(trade.entryPrice)}</TableCell>
      <TableCell>{trade.exitPrice == null ? '—' : formatPrice(trade.exitPrice)}</TableCell>
      <TableCell>{exitLabel(trade)}</TableCell>
      <TableCell className={result == null ? '' : result >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{result == null ? '—' : formatMoney(result, trade.quoteCurrency)}</TableCell>
      <TableCell>{trade.status === 'closed' ? '已平仓' : '持仓中'}</TableCell>
      <TableCell>
        <TradeNote trade={trade} pending={pending} onSave={onSaveNote} />
      </TableCell>
      <TableCell>
        <div className="flex justify-start gap-1">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/trades/${trade.id}`}>修改</Link>
          </Button>
          <Button type="button" variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onDelete}>
            <Trash2 aria-hidden="true" />
            删除
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}

/**
 * Shows that a trade has a remark. The text itself opens in a dialog for editing or removal.
 * @param trade - The row that owns the remark.
 * @param pending - Whether the ledger is already writing.
 * @param onSave - Persists the trade with the new remark.
 */
function TradeNote({ trade, pending, onSave }: { trade: Trade; pending: boolean; onSave: (trade: Trade, done: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(trade.factNote)
  const [saving, setSaving] = useState(false)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const note = trade.factNote.trim()
  if (!note) return null

  function save(next: string, done: string) {
    setSaving(true)
    void onSave({ ...trade, factNote: next }, done).then(() => setOpen(false)).catch(() => undefined).finally(() => setSaving(false))
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="有备注"
        onClick={() => {
          setDraft(trade.factNote)
          setOpen(true)
        }}
      >
        <span aria-hidden="true" className="size-2 rounded-full bg-destructive" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{trade.symbol} 的备注</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`note-${trade.id}`}>备注</Label>
            <Textarea
              id={`note-${trade.id}`}
              value={draft}
              autoFocus
              placeholder="例如：按计划进场"
              className="max-h-[10lh] min-h-[3lh] w-full"
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={pending || saving}
              onClick={() => setConfirmingClear(true)}
            >
              <Trash2 aria-hidden="true" />
              删除
            </Button>
            <Button
              type="button"
              disabled={pending || saving || draft.trim() === note}
              onClick={() => save(draft.trim(), '已保存备注')}
            >
              {saving ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmingClear}
        title="删除这条备注？"
        body="这条备注会从这笔交易里去掉。"
        confirmLabel="删除"
        onResult={(confirmed) => {
          setConfirmingClear(false)
          if (confirmed) save('', '已删除备注')
        }}
      />
    </>
  )
}

type ExitKind = 'target' | 'stop'

/**
 * Classifies a closed trade by which planned price the exit reached.
 * A long exit at or beyond the take-profit is 止盈, and at or through the stop is 止损. Shorts mirror that.
 * An exit sitting between the two levels uses the nearer price. Open trades have no exit yet.
 * @param trade - The recorded fill.
 * @returns `target` or `stop`, or null while the position is still open.
 */
function exitKind(trade: Trade): ExitKind | null {
  if (trade.exitPrice == null) return null
  const exit = trade.exitPrice
  const target = trade.takeProfit
  const stop = trade.initialStop
  const hitTarget = target != null && (trade.direction === 'long' ? exit >= target : exit <= target)
  const hitStop = trade.direction === 'long' ? exit <= stop : exit >= stop
  if (hitTarget && !hitStop) return 'target'
  if (hitStop && !hitTarget) return 'stop'
  if (target == null) return 'stop'
  return Math.abs(exit - target) <= Math.abs(exit - stop) ? 'target' : 'stop'
}

/**
 * Renders the exit label. Color repeats the words so the state is still readable without hue.
 * @param trade - The row being shown.
 * @returns A dash while open, otherwise 止盈出场 or 止损出场.
 */
function exitLabel(trade: Trade) {
  const kind = exitKind(trade)
  if (kind == null) return '—'
  const target = kind === 'target'
  return <span className={target ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{target ? '止盈出场' : '止损出场'}</span>
}

/**
 * Direction and leverage in one tag, such as 多/5x.
 * @param trade - The row being shown.
 * @returns 多 or 空, with the leverage multiple when one is stored.
 */
function sideLabel(trade: Trade): string {
  const side = trade.direction === 'long' ? '多' : '空'
  if (trade.leverage == null) return side
  const multiple = Number.isInteger(trade.leverage) ? String(trade.leverage) : String(Number(trade.leverage.toFixed(2)))
  return `${side}/${multiple}x`
}

function compare(a: Trade, b: Trade, key: SortKey): number {
  if (key === 'symbol') return a.symbol.localeCompare(b.symbol, 'zh')
  if (key === 'pnl') return (netPnl(a) ?? 0) - (netPnl(b) ?? 0)
  return Date.parse(a.entryAt) - Date.parse(b.entryAt)
}
