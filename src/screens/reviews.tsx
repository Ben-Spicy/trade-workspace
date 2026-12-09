'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { DeskLoading, EmptyCard, PageHead } from '@/components/shell'
import { formatMoney } from '@/domain/format'
import { netPnl } from '@/domain/metrics'
import { formatStamp } from '@/domain/time'
import type { Review, Trade } from '@/domain/types'
import { useDesk } from '@/state/desk'

/** Reviews stay separate from the fill, so the story can be rewritten without changing the prices. */
export function ReviewsPage() {
  const params = useParams()
  const tradeId = typeof params.tradeId === 'string' ? params.tradeId : undefined
  const desk = useDesk()
  const closed = desk.ledger.trades.filter((trade) => trade.status === 'closed')
  const pending = closed.filter((trade) => !desk.ledger.reviews.some((review) => review.tradeId === trade.id))
  const selected = closed.find((trade) => trade.id === tradeId) ?? pending[0] ?? closed[0]
  if (!desk.ready) return <DeskLoading />
  return (
    <>
      <PageHead title="交易复盘" lede="先写清发生了什么，再判断决策是否站得住。" />
      {closed.length === 0 ? (
        <EmptyCard title="还没有可以复盘的平仓" body="一笔交易平仓之后，再来写事实、决策和教训。" />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>待补充 {pending.length} 笔</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ul className="flex flex-col gap-2">
                {pending.map((trade) => (
                  <li key={trade.id}>
                    <Link href={`/reviews/${trade.id}`} aria-current={selected?.id === trade.id ? 'page' : undefined} className="underline-offset-4 hover:underline">
                      {trade.symbol} · {formatStamp(trade.exitAt, desk.ledger.settings.timezone)}
                    </Link>
                  </li>
                ))}
              </ul>
              <h2 className="text-base font-medium">已写过</h2>
              <ul className="flex flex-col gap-2">
                {closed.filter((trade) => !pending.includes(trade)).slice(0, 12).map((trade) => (
                  <li key={trade.id}>
                    <Link href={`/reviews/${trade.id}`} aria-current={selected?.id === trade.id ? 'page' : undefined} className="underline-offset-4 hover:underline">{trade.symbol}</Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          {selected ? <ReviewEditor key={selected.id} trade={selected} review={desk.ledger.reviews.find((item) => item.tradeId === selected.id)} /> : null}
        </div>
      )}
    </>
  )
}

function ReviewEditor({ trade, review }: { trade: Trade; review?: Review }) {
  const desk = useDesk()
  const [facts, setFacts] = useState(review?.facts ?? trade.factNote)
  const [decision, setDecision] = useState(review?.decision ?? trade.decisionNote)
  const [lesson, setLesson] = useState(review?.lesson ?? '')
  const [nextAction, setNextAction] = useState(review?.nextAction ?? '')
  const result = netPnl(trade)
  function submit(event: FormEvent) {
    event.preventDefault()
    const now = new Date().toISOString()
    void desk.saveReview({
      id: review?.id ?? crypto.randomUUID(),
      tradeId: trade.id,
      facts,
      decision,
      lesson,
      nextAction,
      createdAt: review?.createdAt ?? now,
      updatedAt: now,
    })
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle id="review-title">{trade.symbol}</CardTitle>
        <CardDescription className={result == null ? '' : result >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>{result == null ? '—' : formatMoney(result, trade.quoteCurrency)} · {trade.versionLabel}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={submit} aria-labelledby="review-title">
          <Field>
            <FieldLabel htmlFor="facts">事实</FieldLabel>
            <Textarea id="facts" name="facts" required rows={4} value={facts} onChange={(event) => setFacts(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="decision">决策</FieldLabel>
            <Textarea id="decision" name="decision" required rows={4} value={decision} onChange={(event) => setDecision(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="lesson">教训</FieldLabel>
            <Textarea id="lesson" name="lesson" rows={3} value={lesson} onChange={(event) => setLesson(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="next">下次怎么做</FieldLabel>
            <Textarea id="next" name="next" rows={2} value={nextAction} onChange={(event) => setNextAction(event.target.value)} />
          </Field>
          <Button type="submit" disabled={desk.pending}>保存复盘</Button>
        </form>
      </CardContent>
    </Card>
  )
}
