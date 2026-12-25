'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { FileText, Trash2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog, EmptyCard } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { rewardToRisk } from '@/domain/metrics'
import { parseDecimal } from '@/domain/format'
import { instantToWall, wallToInstant } from '@/domain/time'
import type { Attachment, Ledger, StrategyRule, Trade } from '@/domain/types'
import { syncUserInvalid } from '@/lib/validity'
import { useDesk } from '@/state/desk'

const TIMEFRAMES = ['15m', '1H', '4H', '1D'] as const
const PRICE = String.raw`\d+(\.\d+)?`

/** Entry form. The side card restates the planned prices and the payoff ratio as the fields change. */
export function TradeForm({
  ledger,
  initial,
  onSubmit,
}: {
  ledger: Ledger
  initial?: Trade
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
  const [status, setStatus] = useState<'open' | 'closed'>(initial?.status ?? 'open')
  const [timeframe, setTimeframe] = useState(initial?.timeframe || '1H')
  const [entryAt, setEntryAt] = useState(initial ? instantToWall(initial.entryAt, zone) : '')
  const [exitAt, setExitAt] = useState(initial?.exitAt ? instantToWall(initial.exitAt, zone) : '')
  const [entryAmount, setEntryAmount] = useState(startingNotional(initial))
  const [leverage, setLeverage] = useState(initial?.leverage == null ? '' : decimalText(initial.leverage))
  const [entryPrice, setEntryPrice] = useState(initial ? String(initial.entryPrice) : '')
  const [exitPrice, setExitPrice] = useState(initial?.exitPrice == null ? '' : String(initial.exitPrice))
  const [targetPrice, setTargetPrice] = useState(initial?.takeProfit == null ? '' : String(initial.takeProfit))
  const [stopPrice, setStopPrice] = useState(initial ? String(initial.initialStop) : '')
  const [targetRuleChoice, setTargetRuleChoice] = useState(initial?.takeProfitRule ?? '')
  const [stopRuleChoice, setStopRuleChoice] = useState(initial?.stopRule ?? '')
  const [entryReason, setEntryReason] = useState(initial?.factNote ?? '')
  const [exitReason, setExitReason] = useState(initial?.decisionNote ?? '')
  const [localFiles, setLocalFiles] = useState<LocalFile[]>([])
  const localFilesRef = useRef(localFiles)
  localFilesRef.current = localFiles
  useEffect(() => () => {
    for (const item of localFilesRef.current) URL.revokeObjectURL(item.url)
  }, [])
  const selectedStrategy = ledger.strategies.find((item) => item.id === strategyId)
  const strategyVersions = ledger.versions
    .filter((item) => item.strategyId === strategyId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const selectedVersion = strategyVersions.find((item) => item.versionLabel === selectedStrategy?.currentVersion) ?? strategyVersions[0]
  const targetOptions = ruleBodies(selectedVersion?.rules, '止盈')
  const stopOptions = ruleBodies(selectedVersion?.rules, '止损')
  const targetRule = targetOptions.includes(targetRuleChoice) ? targetRuleChoice : targetOptions[0] ?? ''
  const stopRule = stopOptions.includes(stopRuleChoice) ? stopRuleChoice : stopOptions[0] ?? ''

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
    const closed = status === 'closed'
    const exitOk = closed ? requirePositive(form, 'exit-price', '出场价格要大于 0。') : clearValidity(form, 'exit-price')
    const leverageOk = requirePositive(form, 'leverage', '杠杆要大于 0。')
    const targetOk = requirePositive(form, 'take-profit', '止盈价格要大于 0。')
    const stopOk = requirePositive(form, 'stop-price', '止损价格要大于 0。')
    if (!form.checkValidity() || !amountOk || !entryOk || !exitOk || !leverageOk || !targetOk || !stopOk) {
      form.reportValidity()
      syncUserInvalid(form)
      return
    }
    const now = new Date().toISOString()
    const account = ledger.accounts.find((item) => item.id === accountId)
    const strategy = ledger.strategies.find((item) => item.id === strategyId)
    const notional = parseDecimal(entryAmount)
    const multiple = parseDecimal(leverage)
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
      exitAt: closed ? wallToInstant(exitAt, zone) : null,
      entryPrice: entry,
      exitPrice: closed ? parseDecimal(exitPrice) : null,
      entryNotional: notional,
      leverage: multiple,
      takeProfit: parseDecimal(targetPrice),
      takeProfitRule: targetRule,
      stopRule,
      quantity: (notional * multiple) / entry,
      quantityUnit: initial?.quantityUnit ?? '',
      quoteCurrency: initial?.quoteCurrency ?? 'USDT',
      initialStop: parseDecimal(stopPrice),
      fees: initial?.fees ?? 0,
      slippage: initial?.slippage ?? 0,
      execution: initial?.execution ?? 'as_planned',
      factNote: entryReason.trim(),
      decisionNote: exitReason.trim(),
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    }
    await onSubmit(trade, localFiles.map((item) => item.file))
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

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <form id="trade-record" className="flex flex-col gap-6" onSubmit={handleSubmit} onBlur={syncFromEvent} onInput={syncFromEvent} aria-label="交易记录">
        <Card>
          <CardContent>
        <FieldSet>
          <FieldLegend>标的</FieldLegend>
          <FieldGroup className="grid gap-4 md:grid-cols-3">
            <TextControl id="symbol" name="symbol" label="交易标的" required placeholder="BTCUSDT" value={symbol} onChange={setSymbol} />
            <ChoiceControl id="account" label="市场 / 账户" value={accountId} onChange={setAccountId} options={ledger.accounts.map((account) => ({ id: account.id, label: account.name }))} />
            <ChoiceControl id="strategy" label="关联策略" value={strategyId} onChange={setStrategyId} options={ledger.strategies.map((item) => ({ id: item.id, label: item.name }))} />
            <RadioControl label="交易方向" name="direction" value={direction} onChange={setDirection} options={[{ value: 'long', label: '做多' }, { value: 'short', label: '做空' }]} />
            <RadioControl label="交易状态" name="status" value={status} onChange={(next) => {
              setStatus(next)
              if (next === 'closed' && !exitAt) setExitAt(instantToWall(new Date().toISOString(), zone))
            }} options={[{ value: 'open', label: '持仓中' }, { value: 'closed', label: '已平仓' }]} />
            <RadioControl label="交易周期" name="timeframe" value={timeframe} onChange={setTimeframe} options={TIMEFRAMES.map((item) => ({ value: item, label: item }))} />
          </FieldGroup>
        </FieldSet>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
        <FieldSet>
          <FieldLegend>仓位</FieldLegend>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <TextControl id="entry-at" name="entry-at" label="入场时间" type="datetime-local" required value={entryAt} onChange={setEntryAt} />
            <TextControl id="exit-at" name="exit-at" label="出场时间" type="datetime-local" required={status === 'closed'} disabled={status === 'open'} value={exitAt} onChange={setExitAt} />
            <TextControl id="entry-amount" name="entry-amount" label="入场金额" required inputMode="decimal" pattern={PRICE} placeholder="100" value={entryAmount} onChange={setEntryAmount} />
            <TextControl id="leverage" name="leverage" label="杠杆" required inputMode="decimal" pattern={PRICE} placeholder="例如 10" value={leverage} onChange={setLeverage} />
          </FieldGroup>
        </FieldSet>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
        <FieldSet>
          <FieldLegend>价格</FieldLegend>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <TextControl id="entry-price" name="entry-price" label="入场价格" required inputMode="decimal" pattern={PRICE} placeholder="例如 65000" value={entryPrice} onChange={setEntryPrice} />
            <TextControl id="exit-price" name="exit-price" label="出场价格" required={status === 'closed'} disabled={status === 'open'} inputMode="decimal" pattern={PRICE} placeholder="例如 67000" value={exitPrice} onChange={setExitPrice} />
          </FieldGroup>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <ConditionPrice
              conditionId="take-profit-rule"
              conditionLabel="止盈条件"
              conditions={targetOptions}
              condition={targetRule}
              onCondition={setTargetRuleChoice}
              priceId="take-profit"
              priceName="take-profit"
              priceLabel="止盈价格"
              price={targetPrice}
              onPrice={setTargetPrice}
              placeholder="例如 68000"
            />
            <ConditionPrice
              conditionId="stop-rule"
              conditionLabel="止损条件"
              conditions={stopOptions}
              condition={stopRule}
              onCondition={setStopRuleChoice}
              priceId="stop-price"
              priceName="stop-price"
              priceLabel="止损价格"
              price={stopPrice}
              onPrice={setStopPrice}
              placeholder="例如 64000"
            />
          </FieldGroup>
          <p className={preview.ratio != null && preview.ratio < 2 ? 'text-sm text-destructive' : 'text-sm'}>盈亏比 {preview.ratio == null ? '—' : `1 : ${preview.ratio.toFixed(2)}`}</p>
          {preview.blocked ? <p className="text-sm text-muted-foreground">止损要在亏损一侧，止盈要在盈利一侧，才能算出盈亏比。</p> : null}
        </FieldSet>
          </CardContent>
        </Card>
        <TradeFiles
          tradeId={initial?.id}
          localFiles={localFiles}
          onAdd={(picked, input) => {
            const oversized = picked.find((file) => file.size > 15 * 1024 * 1024)
            if (oversized) {
              input.setCustomValidity(`${oversized.name} 超过 15 MB。`)
              input.reportValidity()
              return
            }
            input.setCustomValidity('')
            input.value = ''
            setLocalFiles((current) => [
              ...current,
              ...picked.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) })),
            ])
          }}
          onRemoveLocal={(id) => {
            setLocalFiles((current) => {
              const target = current.find((item) => item.id === id)
              if (target) URL.revokeObjectURL(target.url)
              return current.filter((item) => item.id !== id)
            })
          }}
        />
        <Field>
          <FieldLabel htmlFor="entry-reason">入场原因</FieldLabel>
          <Textarea
            id="entry-reason"
            name="entry-reason"
            value={entryReason}
            placeholder="例如：三角收敛后回踩入场"
            className="max-h-[10lh] min-h-[3lh] w-full"
            onChange={(event) => setEntryReason(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="exit-reason">出场原因</FieldLabel>
          <Textarea
            id="exit-reason"
            name="exit-reason"
            value={exitReason}
            placeholder="例如：到达止盈"
            className="max-h-[10lh] min-h-[3lh] w-full"
            onChange={(event) => setExitReason(event.target.value)}
          />
        </Field>
      </form>
      <Card className="lg:sticky lg:top-6">
        <CardHeader>
          <CardTitle>{selectedStrategy?.name ?? '策略'}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {groupRules(selectedVersion?.rules ?? []).map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <p className="text-sm font-medium">{group.title}</p>
              <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                {group.bodies.map((body) => {
                  const chosen = (group.title === '止盈' && body === targetRule) || (group.title === '止损' && body === stopRule)
                  return (
                    <li key={body} className={chosen ? 'text-foreground' : undefined}>
                      {body}
                      {chosen ? <span className="ml-2 text-xs text-muted-foreground">本笔</span> : null}
                    </li>
                  )
                })}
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
  placeholder,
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
  placeholder?: string
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} name={name} type={type} required={required} disabled={disabled} inputMode={inputMode} pattern={pattern} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  )
}

/**
 * A planned price tied to one line of the selected strategy.
 * Two to five lines stay visible as radios. A single line is shown as text.
 * The placeholder only shows a price example.
 */
function ConditionPrice({
  conditionId,
  conditionLabel,
  conditions,
  condition,
  onCondition,
  priceId,
  priceName,
  priceLabel,
  price,
  onPrice,
  placeholder,
}: {
  conditionId: string
  conditionLabel: string
  conditions: string[]
  condition: string
  onCondition: (value: string) => void
  priceId: string
  priceName: string
  priceLabel: string
  price: string
  onPrice: (value: string) => void
  placeholder: string
}) {
  return (
    <Field>
      <FieldSet>
        <FieldLegend variant="label">{conditionLabel}</FieldLegend>
        {conditions.length === 0 ? (
          <p id={conditionId} className="text-sm text-muted-foreground">这条策略还没有{conditionLabel}</p>
        ) : conditions.length === 1 ? (
          <p id={conditionId} className="text-sm text-muted-foreground">{conditions[0]}</p>
        ) : conditions.length < 6 ? (
          <RadioGroup name={conditionId} value={condition} onValueChange={onCondition} className="flex flex-col gap-2">
            {conditions.map((body, index) => (
              <div key={`${body}-${index}`} className="flex items-start gap-2">
                <RadioGroupItem value={body} id={`${conditionId}-${index}`} className="mt-0.5" />
                <Label htmlFor={`${conditionId}-${index}`} className="leading-snug font-normal">{body}</Label>
              </div>
            ))}
          </RadioGroup>
        ) : (
          <Select value={condition} onValueChange={onCondition}>
            <SelectTrigger id={conditionId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {conditions.map((body, index) => (
                <SelectItem key={`${body}-${index}`} value={body}>{body}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FieldSet>
      <FieldLabel htmlFor={priceId}>{priceLabel}</FieldLabel>
      <Input id={priceId} name={priceName} required inputMode="decimal" pattern={PRICE} placeholder={placeholder} value={price} onChange={(event) => onPrice(event.target.value)} />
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
 * Lines of one titled group, in the order they were written.
 * @param rules - Rules on the selected strategy version.
 * @param title - Group title, such as 止盈 or 止损.
 * @returns Non-empty rule bodies.
 */
function ruleBodies(rules: StrategyRule[] | undefined, title: string): string[] {
  return (rules ?? []).filter((rule) => rule.title === title && rule.body.trim()).map((rule) => rule.body)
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
 * Clears a custom validation message left on a field that is no longer checked.
 * @param form - The trade form.
 * @param name - Input name.
 * @returns True so the caller can treat the field as valid.
 */
function clearValidity(form: HTMLFormElement, name: string): boolean {
  const field = form.elements.namedItem(name)
  if (field instanceof HTMLInputElement) field.setCustomValidity('')
  return true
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

interface LocalFile {
  id: string
  file: File
  url: string
}

/**
 * Attachment picker. Newly chosen files preview at once. Files already stored on the trade can be opened or removed.
 * @param tradeId - The trade being edited, when one exists.
 * @param localFiles - Files chosen in this visit, not yet written.
 * @param onAdd - Appends files that passed the size check.
 * @param onRemoveLocal - Drops one file chosen in this visit.
 */
function TradeFiles({
  tradeId,
  localFiles,
  onAdd,
  onRemoveLocal,
}: {
  tradeId?: string
  localFiles: LocalFile[]
  onAdd: (files: File[], input: HTMLInputElement) => void
  onRemoveLocal: (id: string) => void
}) {
  const desk = useDesk()
  const saved = desk.ledger.attachments.filter((item) => tradeId != null && item.tradeId === tradeId)
  const savedKey = saved.map((item) => item.id).join('|')
  const [savedUrls, setSavedUrls] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<{ name: string; url: string; kind: 'image' | 'pdf' } | null>(null)
  const [removing, setRemoving] = useState<Attachment | null>(null)
  useEffect(() => {
    if (!tradeId) return
    let cancel = false
    const current = desk.ledger.attachments.filter((item) => item.tradeId === tradeId)
    void Promise.all(current.map(async (item) => {
      try {
        return { id: item.id, url: await desk.fileUrl(item.id) }
      } catch {
        return { id: item.id, url: null }
      }
    }))
      .then((rows) => {
        if (cancel) return
        const next: Record<string, string> = {}
        for (const row of rows) if (row.url) next[row.id] = row.url
        setSavedUrls(next)
      })
      .catch(() => undefined)
    return () => {
      cancel = true
    }
  }, [desk, savedKey, tradeId])
  const tiles = [
    ...saved.map((item) => ({
      id: item.id,
      name: item.fileName,
      url: savedUrls[item.id] ?? '',
      kind: fileKind(item.fileName, item.mimeType),
      stored: item,
    })),
    ...localFiles.map((item) => ({
      id: item.id,
      name: item.file.name,
      url: item.url,
      kind: fileKind(item.file.name, item.file.type),
      stored: null as Attachment | null,
    })),
  ]
  return (
    <FieldSet>
      <FieldLegend id="trade-files-legend">附件</FieldLegend>
      <Input
        id="files"
        name="files"
        type="file"
        aria-labelledby="trade-files-legend"
        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
        multiple
        onChange={(event) => onAdd([...(event.target.files ?? [])], event.target)}
      />
      {tiles.length === 0 ? null : (
        <ul className="flex flex-wrap gap-3">
          {tiles.map((tile) => (
            <li key={tile.id} className="flex w-28 flex-col gap-1">
              <button
                type="button"
                className="flex aspect-square items-center justify-center overflow-hidden rounded-lg ring-1 ring-foreground/10 disabled:opacity-50"
                aria-label={`预览 ${tile.name}`}
                disabled={!tile.url}
                onClick={() => setPreview({ name: tile.name, url: tile.url, kind: tile.kind })}
              >
                {tile.kind === 'image' && tile.url ? (
                  <img src={tile.url} alt="" className="size-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-1 px-2 text-center text-xs text-muted-foreground">
                    <FileText aria-hidden="true" />
                    {tile.kind === 'pdf' ? 'PDF' : '图片'}
                  </span>
                )}
              </button>
              <span className="truncate text-xs" title={tile.name}>{tile.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={desk.pending}
                onClick={() => {
                  if (tile.stored) setRemoving(tile.stored)
                  else onRemoveLocal(tile.id)
                }}
              >
                <Trash2 aria-hidden="true" />
                删除
              </Button>
            </li>
          ))}
        </ul>
      )}
      {preview ? (
        <Dialog open onOpenChange={(open) => { if (!open) setPreview(null) }}>
          <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{preview.name}</DialogTitle>
            </DialogHeader>
            {preview.kind === 'pdf' ? (
              <iframe title={preview.name} src={preview.url} className="h-[min(70vh,calc(100dvh-8rem))] w-full rounded-lg" />
            ) : (
              <img src={preview.url} alt={preview.name} className="max-h-[min(70vh,calc(100dvh-8rem))] w-full object-contain" />
            )}
          </DialogContent>
        </Dialog>
      ) : null}
      <ConfirmDialog
        open={Boolean(removing)}
        title="删除这个附件？"
        body={`「${removing?.fileName ?? ''}」会从这笔交易里去掉。`}
        confirmLabel="删除"
        onResult={(confirmed) => {
          const id = removing?.id
          setRemoving(null)
          if (confirmed && id) void desk.deleteAttachment(id)
        }}
      />
    </FieldSet>
  )
}

/**
 * Image files preview as pictures. Everything else accepted by the picker is a PDF.
 * @param name - Original file name.
 * @param mime - MIME type from the browser or the stored row.
 * @returns Which preview to render.
 */
function fileKind(name: string, mime: string): 'image' | 'pdf' {
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf' || name.toLowerCase().endsWith('.pdf')) return 'pdf'
  return 'image'
}
