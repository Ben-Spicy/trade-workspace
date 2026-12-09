'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyCard } from '@/components/shell'
import { rewardToRisk } from '@/domain/metrics'
import { parseDecimal } from '@/domain/format'
import { instantToWall, wallToInstant } from '@/domain/time'
import type { Ledger, StrategyRule, Trade } from '@/domain/types'
import { syncUserInvalid } from '@/lib/validity'

const TIMEFRAMES = ['15m', '1H', '4H', '1D'] as const
const PRICE = String.raw`\d+(\.\d+)?`

/** Entry form. The side card restates the planned prices and the payoff ratio as the fields change. */
export function TradeForm({
  ledger,
  initial,
  pending,
  onSubmit,
}: {
  ledger: Ledger
  initial?: Trade
  pending: boolean
  onSubmit: (trade: Trade, files: File[]) => Promise<void>
}) {
  const zone = ledger.settings.timezone || 'Asia/Shanghai'
  const linkedStrategy = initial?.strategyId && ledger.strategies.some((item) => item.id === initial.strategyId)
    ? initial.strategyId
    : ledger.strategies[0]?.id ?? ''
  const [accountId, setAccountId] = useState(initial?.accountId ?? ledger.settings.defaultAccountId ?? ledger.accounts[0]?.id ?? '')
  const [strategyId, setStrategyId] = useState(linkedStrategy)
  const [symbol, setSymbol] = useState(initial?.symbol ?? '')
  const [direction, setDirection] = useState<'long' | 'short'>(initial?.direction ?? 'long')
  const [status, setStatus] = useState<'open' | 'closed'>(initial?.status ?? 'closed')
  const [timeframe, setTimeframe] = useState(initial?.timeframe || '1H')
  const [entryAt, setEntryAt] = useState(initial ? instantToWall(initial.entryAt, zone) : '')
  const [exitAt, setExitAt] = useState(initial?.exitAt ? instantToWall(initial.exitAt, zone) : '')
  const [entryAmount, setEntryAmount] = useState(startingNotional(initial))
  const [entryPrice, setEntryPrice] = useState(initial ? String(initial.entryPrice) : '')
  const [exitPrice, setExitPrice] = useState(initial?.exitPrice == null ? '' : String(initial.exitPrice))
  const [targetPrice, setTargetPrice] = useState(initial?.takeProfit == null ? '' : String(initial.takeProfit))
  const [stopPrice, setStopPrice] = useState(initial ? String(initial.initialStop) : '')
  const [files, setFiles] = useState<File[]>([])

  const preview = useMemo(() => {
    const entry = parseDecimal(entryPrice)
    const target = parseDecimal(targetPrice)
    const stop = parseDecimal(stopPrice)
    const ratio = rewardToRisk({ direction, entryPrice: entry, takeProfit: target, stopPrice: stop })
    const priced = [entry, target, stop].every((value) => Number.isFinite(value))
    return {
      entry: Number.isFinite(entry) ? entry : null,
      target: Number.isFinite(target) ? target : null,
      stop: Number.isFinite(stop) ? stop : null,
      ratio,
      blocked: priced && ratio == null,
    }
  }, [direction, entryPrice, stopPrice, targetPrice])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const amountOk = requirePositive(form, 'entry-amount', '入场金额要大于 0。')
    const entryOk = requirePositive(form, 'entry-price', '入场价格要大于 0。')
    const exitOk = requirePositive(form, 'exit-price', '出场价格要大于 0。')
    const targetOk = requirePositive(form, 'take-profit', '止盈价格要大于 0。')
    const stopOk = requirePositive(form, 'stop-price', '止损价格要大于 0。')
    if (!form.checkValidity() || !amountOk || !entryOk || !exitOk || !targetOk || !stopOk) {
      form.reportValidity()
      syncUserInvalid(form)
      return
    }
    const now = new Date().toISOString()
    const account = ledger.accounts.find((item) => item.id === accountId)
    const strategy = ledger.strategies.find((item) => item.id === strategyId)
    const notional = parseDecimal(entryAmount)
    const entry = parseDecimal(entryPrice)
    const versionLabel = initial && initial.strategyId === strategyId
      ? initial.versionLabel || strategy?.currentVersion || ''
      : strategy?.currentVersion ?? ''
    const trade: Trade = {
      id: initial?.id ?? crypto.randomUUID(),
      accountId,
      strategyId,
      versionLabel,
      symbol: symbol.trim(),
      venueLabel: account?.venue || account?.name || '',
      direction,
      status,
      timeframe,
      entryAt: wallToInstant(entryAt, zone),
      exitAt: status === 'closed' ? wallToInstant(exitAt, zone) : null,
      entryPrice: entry,
      exitPrice: status === 'closed' ? parseDecimal(exitPrice) : null,
      entryNotional: notional,
      takeProfit: parseDecimal(targetPrice),
      quantity: notional / entry,
      quantityUnit: initial?.quantityUnit ?? '',
      quoteCurrency: initial?.quoteCurrency ?? 'USDT',
      initialStop: parseDecimal(stopPrice),
      fees: initial?.fees ?? 0,
      slippage: initial?.slippage ?? 0,
      execution: initial?.execution ?? 'as_planned',
      factNote: initial?.factNote ?? '',
      decisionNote: initial?.decisionNote ?? '',
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    }
    await onSubmit(trade, files)
  }

  if (ledger.accounts.length === 0) {
    return (
      <EmptyCard
        title="先有一个账户，才能记交易"
        body="账本里还没有市场账户。补上账户和起始权益后，才能记交易。"
      />
    )
  }

  if (ledger.strategies.length === 0) {
    return (
      <EmptyCard
        title="先有一个策略，才能记交易"
        body="到策略研究写好方法。每笔成交都挂在一条策略上。"
      />
    )
  }

  const selectedStrategy = ledger.strategies.find((item) => item.id === strategyId)
  const strategyVersions = ledger.versions
    .filter((item) => item.strategyId === strategyId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const selectedVersion = strategyVersions.find((item) => item.versionLabel === selectedStrategy?.currentVersion) ?? strategyVersions[0]

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <form className="flex flex-col gap-6" onSubmit={handleSubmit} onBlur={syncFromEvent} onInput={syncFromEvent} aria-label="交易记录">
        <FieldSet>
          <FieldLegend>标的</FieldLegend>
          <FieldGroup className="grid gap-4 md:grid-cols-3">
            <TextControl id="symbol" name="symbol" label="交易标的" required value={symbol} onChange={setSymbol} />
            <ChoiceControl id="account" label="市场 / 账户" value={accountId} onChange={setAccountId} options={ledger.accounts.map((account) => ({ id: account.id, label: account.name }))} />
            <ChoiceControl id="strategy" label="关联策略" value={strategyId} onChange={setStrategyId} options={ledger.strategies.map((item) => ({ id: item.id, label: item.name }))} />
            <RadioControl label="交易方向" name="direction" value={direction} onChange={setDirection} options={[{ value: 'long', label: '做多' }, { value: 'short', label: '做空' }]} />
            <RadioControl label="交易状态" name="status" value={status} onChange={setStatus} options={[{ value: 'closed', label: '已平仓' }, { value: 'open', label: '持仓中' }]} />
            <RadioControl label="交易周期" name="timeframe" value={timeframe} onChange={setTimeframe} options={TIMEFRAMES.map((item) => ({ value: item, label: item }))} />
          </FieldGroup>
        </FieldSet>
        <FieldSet>
          <FieldLegend>时间与金额</FieldLegend>
          <FieldGroup className="grid gap-4 md:grid-cols-3">
            <TextControl id="entry-at" name="entry-at" label="入场时间" type="datetime-local" required value={entryAt} onChange={setEntryAt} />
            <TextControl id="exit-at" name="exit-at" label="出场时间" type="datetime-local" required={status === 'closed'} disabled={status === 'open'} value={exitAt} onChange={setExitAt} />
            <TextControl id="entry-amount" name="entry-amount" label="入场金额" required inputMode="decimal" pattern={PRICE} value={entryAmount} onChange={setEntryAmount} />
          </FieldGroup>
        </FieldSet>
        <FieldSet>
          <FieldLegend>价格</FieldLegend>
          <FieldGroup className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <TextControl id="entry-price" name="entry-price" label="入场价格" required inputMode="decimal" pattern={PRICE} value={entryPrice} onChange={setEntryPrice} />
            <TextControl id="exit-price" name="exit-price" label="出场价格" required inputMode="decimal" pattern={PRICE} value={exitPrice} onChange={setExitPrice} />
            <TextControl id="take-profit" name="take-profit" label="止盈价格" required inputMode="decimal" pattern={PRICE} value={targetPrice} onChange={setTargetPrice} />
            <TextControl id="stop-price" name="stop-price" label="止损价格" required inputMode="decimal" pattern={PRICE} value={stopPrice} onChange={setStopPrice} />
          </FieldGroup>
          <p className="text-sm">盈亏比 {preview.ratio == null ? '—' : `1 : ${preview.ratio.toFixed(2)}`}</p>
          {preview.blocked ? <p className="text-sm text-muted-foreground">止损要在亏损一侧，止盈要在盈利一侧，才能算出盈亏比。</p> : null}
        </FieldSet>
        <FieldSet>
          <FieldLegend>附件</FieldLegend>
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="files">截图或 PDF</FieldLabel>
              <Input
                id="files"
                name="files"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                multiple
                onChange={(event) => {
                  const picked = [...(event.target.files ?? [])]
                  const oversized = picked.find((file) => file.size > 15 * 1024 * 1024)
                  if (oversized) {
                    event.target.setCustomValidity(`${oversized.name} 超过 15 MB。`)
                    event.target.reportValidity()
                    return
                  }
                  event.target.setCustomValidity('')
                  setFiles(picked)
                }}
              />
            </Field>
            <Button type="submit" size="lg" disabled={pending} className="w-fit">{pending ? '正在写入…' : initial ? '保存修改' : '记入账本'}</Button>
          </FieldGroup>
        </FieldSet>
      </form>
      <Card className="lg:sticky lg:top-6">
        <CardHeader>
          <CardTitle>{selectedStrategy?.name ?? '策略'}</CardTitle>
          <CardDescription>{selectedVersion ? `${selectedVersion.versionLabel} · 下笔前先对照` : '这条策略还没有写成规则'}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {groupRules(selectedVersion?.rules ?? []).map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <p className="text-sm font-medium">{group.title}</p>
              <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                {group.bodies.map((body) => <li key={body}>{body}</li>)}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function TextControl({
  id,
  name,
  label,
  value,
  onChange,
  description,
  type = 'text',
  required = false,
  disabled = false,
  inputMode,
  pattern,
}: {
  id: string
  name: string
  label: string
  value: string
  onChange: (value: string) => void
  description?: string
  type?: string
  required?: boolean
  disabled?: boolean
  inputMode?: 'decimal' | 'text' | 'url'
  pattern?: string
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} name={name} type={type} required={required} disabled={disabled} inputMode={inputMode} pattern={pattern} value={value} onChange={(event) => onChange(event.target.value)} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  )
}

function ChoiceControl({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (value: string) => void; options: { id: string; label: string }[] }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function RadioControl<T extends string>({ label, name, value, onChange, options }: { label: string; name: string; value: T; onChange: (value: T) => void; options: { value: T; label: string }[] }) {
  return (
    <FieldSet>
      <FieldLegend variant="label">{label}</FieldLegend>
      <RadioGroup name={name} value={value} onValueChange={(next) => onChange(next as T)} className="flex flex-row flex-wrap gap-4">
        {options.map((option) => (
          <div key={option.value} className="flex items-center gap-2">
            <RadioGroupItem value={option.value} id={`${name}-${option.value}`} />
            <Label htmlFor={`${name}-${option.value}`}>{option.label}</Label>
          </div>
        ))}
      </RadioGroup>
    </FieldSet>
  )
}

/**
 * Groups strategy rules that share a title, keeping the written order.
 * @param rules - Rules on the selected strategy version
 * @returns Titles with their lines
 */
function groupRules(rules: StrategyRule[]): { title: string; bodies: string[] }[] {
  const groups: { title: string; bodies: string[] }[] = []
  for (const rule of rules) {
    const found = groups.find((group) => group.title === rule.title)
    if (found) found.bodies.push(rule.body)
    else groups.push({ title: rule.title, bodies: [rule.body] })
  }
  return groups
}

/**
 * Notional shown when the form opens. New trades start at 100 U.
 * Older rows without a stored notional are reconstructed from size times entry price.
 * @param trade - The trade being edited, if any.
 * @returns A plain decimal string for the amount field.
 */
function startingNotional(trade?: Trade): string {
  if (!trade) return '100'
  if (trade.entryNotional != null && trade.entryNotional > 0) return decimalText(trade.entryNotional)
  if (trade.entryPrice > 0 && Number.isFinite(trade.quantity)) return decimalText(trade.quantity * trade.entryPrice)
  return '100'
}

/**
 * Prints a stored number without trailing zeros from binary rounding.
 * @param value - Finite number to show in an input.
 * @returns Decimal text.
 */
function decimalText(value: number): string {
  return value.toFixed(8).replace(/\.?0+$/, '')
}

/**
 * Marks a decimal input invalid when it is empty or not greater than zero.
 * @param form - The trade form.
 * @param name - Input name.
 * @param message - Shown by the browser when the value is not positive.
 * @returns Whether the field is a positive number.
 */
function requirePositive(form: HTMLFormElement, name: string, message: string): boolean {
  const field = form.elements.namedItem(name)
  if (!(field instanceof HTMLInputElement)) return false
  const value = parseDecimal(field.value)
  const ok = Number.isFinite(value) && value > 0
  field.setCustomValidity(ok ? '' : message)
  return ok
}

function syncFromEvent(event: FormEvent<HTMLFormElement>) {
  const target = event.target
  if (target instanceof HTMLInputElement && event.type === 'input') target.setCustomValidity('')
  syncUserInvalid(event.currentTarget)
}
