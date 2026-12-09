'use client'

import { useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DeskLoading, PageHead } from '@/components/shell'
import { formatMoney, formatPercent } from '@/domain/format'
import { equityBefore, netPnl, plannedLoss } from '@/domain/metrics'
import { EXECUTION_LABEL } from '@/domain/types'
import { useDesk } from '@/state/desk'

/** The risk cap and the rules that decide whether a fill was allowed. */
export function DisciplinePage() {
  const desk = useDesk()
  const [cap, setCap] = useState(String(desk.ledger.settings.riskCapPct))
  const [rule, setRule] = useState('')
  const breaches = useMemo(() => desk.ledger.trades.flatMap((trade) => {
    const account = desk.ledger.accounts.find((item) => item.id === trade.accountId)
    if (!account) return []
    const equity = equityBefore(account.startingEquity, desk.ledger.trades.filter((item) => item.accountId === account.id), trade.entryAt, trade.id)
    const risk = plannedLoss(trade)
    const pct = equity > 0 ? (risk / equity) * 100 : null
    const over = pct != null && pct > desk.ledger.settings.riskCapPct
    const offPlan = trade.execution !== 'as_planned'
    if (!over && !offPlan) return []
    return [{ trade, pct, over, result: netPnl(trade) }]
  }), [desk.ledger])
  if (!desk.ready) return <DeskLoading />
  return (
    <>
      <PageHead title="风险与纪律" lede="先守住单笔风险，再谈收益。" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle id="cap-heading">单笔风险上限</CardTitle>
            <CardDescription>按入场前的账户权益计算。超过上限的交易仍可记入，但会标出来。</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form className="flex flex-wrap items-end gap-3" aria-labelledby="cap-heading" onSubmit={(event: FormEvent) => {
              event.preventDefault()
              const value = Number(cap)
              if (!Number.isFinite(value) || value <= 0) return
              void desk.saveSettings({ ...desk.ledger.settings, riskCapPct: value })
            }}>
              <Field>
                <FieldLabel htmlFor="cap">上限（%）</FieldLabel>
                <Input id="cap" name="cap" required inputMode="decimal" pattern="\d+(\.\d+)?" value={cap} onChange={(event) => setCap(event.target.value)} />
              </Field>
              <Button type="submit">保存上限</Button>
            </form>
            <h2 id="rules-heading" className="text-base font-medium">要遵守的规则</h2>
            <ol className="flex flex-col gap-3">
              {desk.ledger.rules.filter((item) => item.active).map((item, index) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
                  <p>{item.body}</p>
                  <Button size="sm" variant="destructive" onClick={() => void desk.deleteRule(item.id)}>移除</Button>
                </li>
              ))}
            </ol>
            <form className="flex flex-col gap-3" aria-labelledby="rules-heading" onSubmit={(event: FormEvent) => {
              event.preventDefault()
              if (!rule.trim()) return
              void desk.saveRule({
                id: crypto.randomUUID(),
                body: rule.trim(),
                sortOrder: desk.ledger.rules.length,
                active: true,
              }).then(() => setRule(''))
            }}>
              <Field>
                <FieldLabel htmlFor="rule">新的一条</FieldLabel>
                <Textarea id="rule" name="rule" rows={2} value={rule} onChange={(event) => setRule(event.target.value)} />
              </Field>
              <Button type="submit" variant="outline">加入</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>越线与偏离</CardTitle>
          </CardHeader>
          <CardContent>
            {breaches.length === 0 ? <p>目前没有超过风险上限或偏离计划的成交。</p> : (
              <ul className="flex flex-col gap-3">
                {breaches.map(({ trade, pct, over, result }) => (
                  <li key={trade.id} className="flex flex-wrap items-center gap-3">
                    <Link href={`/trades/${trade.id}`} className="underline-offset-4 hover:underline">{trade.symbol}</Link>
                    <span className="text-sm text-muted-foreground">{over ? `风险 ${formatPercent((pct ?? 0) / 100, 2)}` : EXECUTION_LABEL[trade.execution]}</span>
                    <span className={result == null ? '' : result >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{result == null ? '持仓中' : formatMoney(result, trade.quoteCurrency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
