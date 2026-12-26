'use client'

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { FileText, GripVertical, Trash2, Upload } from 'lucide-react'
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
import { attachmentPhase, compareAttachments, type Attachment, type AttachmentPhase, type Ledger, type StrategyRule, type Trade } from '@/domain/types'
import { syncUserInvalid } from '@/lib/validity'
import { useDesk, type TradeFileBatch } from '@/state/desk'

const TIMEFRAMES = ['15m', '1H', '4H', '1D'] as const
const PRICE = String.raw`\d+(\.\d+)?`
const FILE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])

/** Entry form. The side card restates the planned prices and the payoff ratio as the fields change. */
export function TradeForm({
  ledger,
  initial,
  onSubmit,
}: {
  ledger: Ledger
  initial?: Trade
  onSubmit: (trade: Trade, files: TradeFileBatch) => Promise<void>
}) {
  const zone = ledger.settings.timezone || 'Asia/Shanghai'
  const draftId = useRef(initial?.id ?? crypto.randomUUID())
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
  const [entryFiles, setEntryFiles] = useState<LocalFile[]>([])
  const [exitFiles, setExitFiles] = useState<LocalFile[]>([])
  const localFilesRef = useRef({ entry: entryFiles, exit: exitFiles })
  localFilesRef.current = { entry: entryFiles, exit: exitFiles }
  useEffect(() => () => {
    for (const item of [...localFilesRef.current.entry, ...localFilesRef.current.exit]) URL.revokeObjectURL(item.url)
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
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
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
      id: initial?.id ?? draftId.current,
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
    try {
      await onSubmit(trade, {
        entry: entryFiles.map(namedFile),
        exit: exitFiles.map(namedFile),
      })
    } catch {
      // The desk already showed the error. Keep the form filled so the files can be chosen again.
    }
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
        <TradeFiles
          tradeId={initial?.id}
          phase="entry"
          legend="入场附件"
          localFiles={entryFiles}
          onAdd={(picked, input) => takePickedFiles(picked, input, setEntryFiles)}
          onRenameLocal={(id, name) => renameLocalFile(id, name, setEntryFiles)}
          onReorderLocal={(ids) => reorderLocalFiles(ids, setEntryFiles)}
          onRemoveLocal={(id) => dropLocalFile(id, setEntryFiles)}
        />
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
        <TradeFiles
          tradeId={initial?.id}
          phase="exit"
          legend="出场附件"
          localFiles={exitFiles}
          onAdd={(picked, input) => takePickedFiles(picked, input, setExitFiles)}
          onRenameLocal={(id, name) => renameLocalFile(id, name, setExitFiles)}
          onReorderLocal={(ids) => reorderLocalFiles(ids, setExitFiles)}
          onRemoveLocal={(id) => dropLocalFile(id, setExitFiles)}
        />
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
  name: string
  url: string
}

/**
 * File sent on save, using the name the user typed when it differs from the original.
 * @param item - Local file still waiting to upload
 * @returns The original file, or a copy with the edited name
 */
function namedFile(item: LocalFile): File {
  if (item.name === item.file.name) return item.file
  return new File([item.file], item.name, { type: item.file.type, lastModified: item.file.lastModified })
}

/**
 * Keeps chosen files that are within the 15 MB cap.
 * @param picked - Files from the picker.
 * @param input - The file input, cleared after a successful pick.
 * @param setFiles - Local list for this picker.
 */
async function takePickedFiles(picked: File[], input: HTMLInputElement, setFiles: (update: (current: LocalFile[]) => LocalFile[]) => void) {
  const rejected = picked.find((file) => !acceptedFile(file))
  const oversized = picked.find((file) => file.size > 15 * 1024 * 1024)
  if (rejected) {
    markFileInvalid(input, `${rejected.name} 不是图片或 PDF。`)
    return
  }
  if (oversized) {
    markFileInvalid(input, `${oversized.name} 超过 15 MB。`)
    return
  }
  const kept: LocalFile[] = []
  for (const file of picked) {
    try {
      // Copy the bytes now. Clearing the picker, or a temp screenshot disappearing later, otherwise leaves a File the browser can no longer read.
      const copy = await snapshotFile(file)
      kept.push({ id: crypto.randomUUID(), file: copy, name: copy.name, url: URL.createObjectURL(copy) })
    } catch {
      markFileInvalid(input, `${file.name} 已经读不到了，请重新选择。`)
      for (const item of kept) URL.revokeObjectURL(item.url)
      return
    }
  }
  input.setCustomValidity('')
  input.removeAttribute('aria-invalid')
  input.value = ''
  setFiles((current) => [...current, ...kept])
}

/**
 * Copies a chosen file into memory so a later save does not depend on the original disk handle.
 * @param file - File from the picker or a drop
 * @returns A new File with the same name, type, and bytes
 * @throws When the browser can no longer read the original file
 */
async function snapshotFile(file: File): Promise<File> {
  const bytes = await file.arrayBuffer()
  return new File([bytes], file.name, { type: file.type || 'application/octet-stream', lastModified: file.lastModified })
}

/**
 * Updates the name of one file chosen in this visit.
 * @param id - Local file id
 * @param name - Name typed on the tile
 * @param setFiles - Local list for this picker
 */
function renameLocalFile(id: string, name: string, setFiles: (update: (current: LocalFile[]) => LocalFile[]) => void) {
  const next = name.trim()
  if (!next) return
  setFiles((current) => current.map((item) => (item.id === id ? { ...item, name: next } : item)))
}

/**
 * Reorders files chosen in this visit to match the tile order.
 * @param ids - Local file ids in display order
 * @param setFiles - Local list for this picker
 */
function reorderLocalFiles(ids: string[], setFiles: (update: (current: LocalFile[]) => LocalFile[]) => void) {
  setFiles((current) => {
    const byId = new Map(current.map((item) => [item.id, item]))
    return ids.map((id) => byId.get(id)).filter((item): item is LocalFile => item != null)
  })
}

/**
 * Shows a file-picker error and keeps the field marked invalid.
 * @param input - The file input for this picker.
 * @param message - How to fix the rejected file.
 */
function markFileInvalid(input: HTMLInputElement, message: string) {
  input.setCustomValidity(message)
  input.setAttribute('aria-invalid', 'true')
  input.reportValidity()
}

/**
 * Accepts screenshots and PDFs, including files whose MIME type the browser leaves blank.
 * @param file - A chosen or dropped file.
 * @returns Whether the trade form can preview it.
 */
function acceptedFile(file: File): boolean {
  if (FILE_TYPES.has(file.type)) return true
  return /\.(png|jpe?g|webp|gif|pdf)$/i.test(file.name)
}

/**
 * Drops one file chosen in this visit and revokes its preview URL.
 * @param id - Local file id.
 * @param setFiles - Local list for this picker.
 */
function dropLocalFile(id: string, setFiles: (update: (current: LocalFile[]) => LocalFile[]) => void) {
  setFiles((current) => {
    const target = current.find((item) => item.id === id)
    if (target) URL.revokeObjectURL(target.url)
    return current.filter((item) => item.id !== id)
  })
}

/**
 * Attachment picker. Newly chosen files preview at once. Files already stored on the trade can be opened or removed.
 * @param tradeId - The trade being edited, when one exists.
 * @param phase - Whether this picker is for entry files or exit files.
 * @param legend - Visible group name.
 * @param localFiles - Files chosen in this visit, not yet written.
 * @param onAdd - Appends files that passed the size check.
 * @param onRenameLocal - Renames one file chosen in this visit.
 * @param onReorderLocal - Reorders files chosen in this visit.
 * @param onRemoveLocal - Drops one file chosen in this visit.
 */
function TradeFiles({
  tradeId,
  phase,
  legend,
  localFiles,
  onAdd,
  onRenameLocal,
  onReorderLocal,
  onRemoveLocal,
}: {
  tradeId?: string
  phase: AttachmentPhase
  legend: string
  localFiles: LocalFile[]
  onAdd: (files: File[], input: HTMLInputElement) => void
  onRenameLocal: (id: string, name: string) => void
  onReorderLocal: (ids: string[]) => void
  onRemoveLocal: (id: string) => void
}) {
  const desk = useDesk()
  const saved = desk.ledger.attachments
    .filter((item) => tradeId != null && item.tradeId === tradeId && attachmentPhase(item) === phase)
    .slice()
    .sort(compareAttachments)
  const savedKey = saved.map((item) => item.id).join('|')
  const [savedUrls, setSavedUrls] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<{ name: string; url: string; kind: 'image' | 'pdf' } | null>(null)
  const [removing, setRemoving] = useState<Attachment | null>(null)
  const [dropping, setDropping] = useState(false)
  const [order, setOrder] = useState<string[] | null>(null)
  const [status, setStatus] = useState('')
  const dragDepth = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const legendId = `trade-files-${phase}-legend`
  const hintId = `trade-files-${phase}-hint`
  const inputId = `trade-files-${phase}`
  const statusId = `trade-files-${phase}-status`
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function receiveDrop(event: DragEvent<HTMLFieldSetElement>) {
    event.preventDefault()
    dragDepth.current = 0
    setDropping(false)
    const input = inputRef.current
    const files = [...(event.dataTransfer?.files ?? [])]
    if (!input || files.length === 0) return
    onAdd(files, input)
  }
  useEffect(() => {
    if (!tradeId) return
    let cancel = false
    const current = desk.ledger.attachments.filter((item) => item.tradeId === tradeId && attachmentPhase(item) === phase)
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
  }, [desk, phase, savedKey, tradeId])
  const tiles = orderTiles([
    ...saved.map((item) => ({
      id: item.id,
      name: item.fileName,
      url: savedUrls[item.id] ?? '',
      kind: fileKind(item.fileName, item.mimeType),
      stored: item,
    })),
    ...localFiles.map((item) => ({
      id: item.id,
      name: item.name,
      url: item.url,
      kind: fileKind(item.name, item.file.type),
      stored: null as Attachment | null,
    })),
  ], order)
  function onDragEnd(event: DragEndEvent) {
    const overId = event.over?.id
    if (!overId || event.active.id === overId) return
    const ids = tiles.map((tile) => tile.id)
    const from = ids.indexOf(String(event.active.id))
    const to = ids.indexOf(String(overId))
    if (from < 0 || to < 0) return
    const next = arrayMove(ids, from, to)
    setOrder(next)
    const savedIds = next.filter((id) => saved.some((item) => item.id === id))
    const localIds = next.filter((id) => localFiles.some((item) => item.id === id))
    if (localIds.length > 0) onReorderLocal(localIds)
    if (savedIds.length > 1) void desk.saveAttachmentOrder(savedIds).then(() => setOrder(null)).catch(() => setOrder(null))
    else setOrder(null)
    const moved = tiles[from]
    if (moved) setStatus(`「${moved.name}」已移到第 ${to + 1} 位，共 ${next.length} 个`)
  }
  return (
    <FieldSet
      data-drop={dropping ? 'over' : undefined}
      className="rounded-xl border border-dashed border-input px-3 py-3 data-[drop=over]:border-ring data-[drop=over]:bg-muted/50"
      onDragEnter={(event) => {
        if (![...event.dataTransfer.types].includes('Files')) return
        event.preventDefault()
        dragDepth.current += 1
        setDropping(true)
      }}
      onDragOver={(event) => {
        if ([...event.dataTransfer.types].includes('Files')) event.preventDefault()
      }}
      onDragLeave={() => {
        dragDepth.current -= 1
        if (dragDepth.current <= 0) {
          dragDepth.current = 0
          setDropping(false)
        }
      }}
      onDrop={receiveDrop}
    >
      <FieldLegend id={legendId}>{legend}</FieldLegend>
      <Input
        ref={inputRef}
        id={inputId}
        name={inputId}
        type="file"
        aria-labelledby={legendId}
        aria-describedby={hintId}
        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
        multiple
        onChange={(event) => onAdd([...(event.target.files ?? [])], event.target)}
      />
      <p id={hintId} className="flex items-center gap-2 text-sm text-muted-foreground">
        <Upload aria-hidden="true" />
        {dropping ? '松开即可添加' : '也可以把图片或 PDF 拖到这里。'}
      </p>
      <p id={statusId} role="status" className="sr-only">{status}</p>
      {tiles.length === 0 ? null : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={tiles.map((tile) => tile.id)} strategy={rectSortingStrategy}>
            <ul className="flex flex-wrap gap-3">
              {tiles.map((tile) => (
                <SortableFile
                  key={tile.id}
                  tile={tile}
                  pending={desk.pending}
                  onPreview={() => setPreview({ name: tile.name, url: tile.url, kind: tile.kind })}
                  liveRename={!tile.stored}
                  onRename={(name) => {
                    if (tile.stored) {
                      if (name !== tile.stored.fileName) void desk.renameAttachment(tile.stored.id, name)
                    } else onRenameLocal(tile.id, name)
                  }}
                  onRemove={() => {
                    if (tile.stored) setRemoving(tile.stored)
                    else onRemoveLocal(tile.id)
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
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

interface FileTile {
  id: string
  name: string
  url: string
  kind: 'image' | 'pdf'
  stored: Attachment | null
}

/**
 * One attachment tile. The grip starts a reorder. The name field can be edited in place.
 */
function SortableFile({
  tile,
  pending,
  liveRename,
  onPreview,
  onRename,
  onRemove,
}: {
  tile: FileTile
  pending: boolean
  liveRename: boolean
  onPreview: () => void
  onRename: (name: string) => void
  onRemove: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: tile.id })
  const [draft, setDraft] = useState(tile.name)
  useEffect(() => {
    setDraft(tile.name)
  }, [tile.name])
  function commitName() {
    const next = draft.trim()
    if (!next) {
      setDraft(tile.name)
      return
    }
    if (next !== tile.name) onRename(next)
    else setDraft(tile.name)
  }
  function onNameKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (event.nativeEvent.isComposing) return
    event.currentTarget.blur()
  }
  return (
    <li
      ref={setNodeRef}
      className="flex w-32 flex-col gap-1"
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.7 : undefined }}
    >
      <div className="relative">
        <button
          type="button"
          className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg ring-1 ring-foreground/10 disabled:opacity-50"
          aria-label={`预览 ${tile.name}`}
          disabled={!tile.url}
          onClick={onPreview}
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
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="absolute top-1 left-1 inline-flex size-7 cursor-grab items-center justify-center rounded-md bg-background/90 text-foreground shadow-sm touch-none select-none active:cursor-grabbing"
          aria-label={`拖动 ${tile.name}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden="true" />
        </button>
      </div>
      <Input
        value={draft}
        aria-label={`文件名 ${tile.name}`}
        className="h-7 px-1.5 text-xs"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value
          setDraft(next)
          if (liveRename && next.trim()) onRename(next.trim())
        }}
        onBlur={commitName}
        onKeyDown={onNameKey}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={pending}
        onClick={onRemove}
      >
        <Trash2 aria-hidden="true" />
        删除
      </Button>
    </li>
  )
}

/**
 * Keeps tiles in a drag order when one is in progress, and appends files added afterwards.
 * @param tiles - Saved files followed by files chosen in this visit
 * @param order - Tile ids after the latest drag, if any
 * @returns Tiles in display order
 */
function orderTiles(tiles: FileTile[], order: string[] | null): FileTile[] {
  if (!order) return tiles
  const byId = new Map(tiles.map((tile) => [tile.id, tile]))
  const ranked = order.map((id) => byId.get(id)).filter((tile): tile is FileTile => tile != null)
  const seen = new Set(ranked.map((tile) => tile.id))
  return [...ranked, ...tiles.filter((tile) => !seen.has(tile.id))]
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
