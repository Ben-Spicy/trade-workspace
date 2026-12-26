'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Save, SquarePen, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TradeForm } from '@/components/trade-form'
import { ConfirmDialog, DeskLoading, EmptyCard, PageHead } from '@/components/shell'
import type { Trade } from '@/domain/types'
import { useDesk, type TradeFileBatch } from '@/state/desk'

/** Create or edit one fill. The preview is part of the form, not a separate calculator. */
export function RecordPage() {
  const params = useParams()
  const id = typeof params.id === 'string' ? params.id : undefined
  const router = useRouter()
  const desk = useDesk()
  const [confirming, setConfirming] = useState(false)
  const initial = id ? desk.ledger.trades.find((trade) => trade.id === id) : undefined
  const canRecord = desk.ledger.accounts.length > 0 && desk.ledger.strategies.length > 0
  if (!desk.ready) return <DeskLoading />
  if (id && !initial) {
    return (
      <EmptyCard
        title="找不到这笔交易"
        body="这笔成交不在当前账本里。"
        actions={<Button variant="outline" asChild><Link href="/trades"><ArrowLeft aria-hidden="true" />返回</Link></Button>}
      />
    )
  }
  return (
    <>
      <PageHead
        title={initial ? '修改交易' : '记录交易'}
        actions={
          <>
            {canRecord ? (
              <Button type="submit" form="trade-record" disabled={desk.pending}>
                {desk.pending ? null : initial ? <SquarePen aria-hidden="true" /> : <Save aria-hidden="true" />}
                {desk.pending ? '正在写入…' : initial ? '修改' : '保存'}
              </Button>
            ) : null}
            {initial ? (
              <Button type="button" variant="destructive" disabled={desk.pending} onClick={() => setConfirming(true)}>
                <Trash2 aria-hidden="true" />
                删除
              </Button>
            ) : null}
            <Button variant="outline" asChild><Link href="/trades"><ArrowLeft aria-hidden="true" />返回</Link></Button>
          </>
        }
      />
      <TradeForm
        ledger={desk.ledger}
        initial={initial}
        onSubmit={async (trade: Trade, files: TradeFileBatch) => {
          await desk.saveTrade(trade, files)
          router.push('/trades')
        }}
      />
      <ConfirmDialog
        open={confirming && Boolean(initial)}
        title="删除这笔交易？"
        body="成交、复盘和附件会一起从账本里去掉。已经导出的 CSV 不会改变。"
        confirmLabel="删除"
        onResult={(confirmed) => {
          setConfirming(false)
          if (confirmed && initial) void desk.deleteTrade(initial.id).then(() => router.push('/trades'))
        }}
      />
    </>
  )
}
