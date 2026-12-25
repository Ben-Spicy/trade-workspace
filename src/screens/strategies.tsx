'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus, SquarePen, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { ConfirmDialog, DeskLoading, PageHead } from '@/components/shell'
import type { Strategy, StrategyRule, StrategyVersion } from '@/domain/types'
import { useDesk } from '@/state/desk'

interface Line {
  id: string
  text: string
}

const ORDER_KEY = 'trade-desk-strategy-order'

/** Strategies stay written down. Their results are counted from linked trades. */
export function StrategiesPage() {
  const desk = useDesk()
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorStrategy, setEditorStrategy] = useState<Strategy | undefined>()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [removing, setRemoving] = useState<Strategy | null>(null)
  const [leavingId, setLeavingId] = useState<string | null>(null)
  const [order, setOrder] = useState<string[] | null>(null)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState('')
  const knownIds = useRef<Set<string> | null>(null)
  const enteringIds = useRef(new Set<string>())
  const announceTimer = useRef<number | null>(null)
  const migrated = useRef(false)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const strategies = orderStrategies(desk.ledger.strategies, order)
  useEffect(() => {
    if (!desk.ready || migrated.current) return
    migrated.current = true
    const saved = readOrder()
    if (!saved) return
    void desk.saveStrategyOrder(saved).then(() => localStorage.removeItem(ORDER_KEY)).catch(() => undefined)
  }, [desk.ready, desk])
  useEffect(() => () => {
    if (announceTimer.current !== null) window.clearTimeout(announceTimer.current)
  }, [])
  if (desk.ready && knownIds.current === null) {
    knownIds.current = new Set(strategies.map((strategy) => strategy.id))
  }
  if (knownIds.current) {
    for (const strategy of strategies) {
      if (!knownIds.current.has(strategy.id)) enteringIds.current.add(strategy.id)
    }
  }
  useEffect(() => {
    if (!desk.ready || knownIds.current === null) return
    for (const strategy of desk.ledger.strategies) knownIds.current.add(strategy.id)
  }, [desk.ready, desk.ledger.strategies])
  function announce(message: string) {
    setStatus('')
    if (announceTimer.current !== null) window.clearTimeout(announceTimer.current)
    announceTimer.current = window.setTimeout(() => setStatus(message), 500)
  }
  function onDragStart(_event: DragStartEvent) {
    setDragging(true)
  }
  function onDragEnd(event: DragEndEvent) {
    setDragging(false)
    const overId = event.over?.id
    if (!overId || event.active.id === overId) return
    const ids = strategies.map((strategy) => strategy.id)
    const from = ids.indexOf(String(event.active.id))
    const to = ids.indexOf(String(overId))
    if (from < 0 || to < 0) return
    const next = arrayMove(ids, from, to)
    setOrder(next)
    void desk.saveStrategyOrder(next).then(() => setOrder(null)).catch(() => setOrder(null))
    const moved = strategies[from]
    if (moved) announce(`「${moved.name}」已移到第 ${to + 1} 位，共 ${next.length} 条`)
  }
  if (!desk.ready) return <DeskLoading />
  const editingVersion = editorStrategy
    ? desk.ledger.versions.find((item) => item.strategyId === editorStrategy.id && item.versionLabel === editorStrategy.currentVersion)
    : undefined
  return (
    <>
      <PageHead
        title="策略研究"
        lede="把交易方法写清楚，用真实结果检验，而不是凭感觉判断。"
        actions={(
          <Button onClick={() => {
            setEditorStrategy(undefined)
            setEditorOpen(true)
          }}>
            <Plus aria-hidden="true" />
            新建策略
          </Button>
        )}
      />
      {strategies.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquarePen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>还没有策略</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={onDragStart}
          onDragCancel={() => setDragging(false)}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={strategies.map((strategy) => strategy.id)} strategy={rectSortingStrategy}>
            <ul
              className="strategy-board grid w-full min-w-0 gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]"
              aria-label="策略"
              data-dragging={dragging ? '' : undefined}
            >
              {strategies.map((strategy) => (
                <SortableStrategy
                  key={strategy.id}
                  strategy={strategy}
                  versions={desk.ledger.versions}
                  entering={enteringIds.current.has(strategy.id)}
                  leaving={leavingId === strategy.id}
                  onEdit={(next) => {
                    setEditorStrategy(next)
                    setEditorOpen(true)
                  }}
                  onDelete={(next) => {
                    setRemoving(next)
                    setConfirmOpen(true)
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <p className="strategy-status" role="status">{status}</p>
      <StrategyDialog
        open={editorOpen}
        strategy={editorStrategy}
        version={editingVersion}
        onClose={() => setEditorOpen(false)}
      />
      <ConfirmDialog
        open={confirmOpen}
        title="删除这条策略？"
        body={`「${removing?.name ?? ''}」会从账本里去掉，不能恢复。`}
        confirmLabel="删除"
        onResult={(confirmed) => {
          const id = removing?.id
          setConfirmOpen(false)
          if (!confirmed || !id) return
          void leaveThenDelete(id, setLeavingId, async () => {
            await desk.deleteStrategy(id)
          })
        }}
      />
    </>
  )
}

function SortableStrategy({
  strategy,
  versions,
  entering,
  leaving,
  onEdit,
  onDelete,
}: {
  strategy: Strategy
  versions: StrategyVersion[]
  entering: boolean
  leaving: boolean
  onEdit: (strategy: Strategy) => void
  onDelete: (strategy: Strategy) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: strategy.id })
  return (
    <li
      ref={setNodeRef}
      data-strategy-id={strategy.id}
      data-enter={entering ? '' : undefined}
      data-leaving={leaving ? '' : undefined}
      data-dragging={isDragging ? '' : undefined}
      className="strategy-card min-w-0"
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <StrategyCard
        strategy={strategy}
        versions={versions}
        handleRef={setActivatorNodeRef}
        handleProps={{ ...attributes, ...listeners }}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </li>
  )
}

function StrategyCard({
  strategy,
  versions,
  handleRef,
  handleProps,
  onEdit,
  onDelete,
}: {
  strategy: Strategy
  versions: StrategyVersion[]
  handleRef: (node: HTMLElement | null) => void
  handleProps: Record<string, unknown>
  onEdit: (strategy: Strategy) => void
  onDelete: (strategy: Strategy) => void
}) {
  const version = versions.find((item) => item.strategyId === strategy.id && item.versionLabel === strategy.currentVersion)
  const groups = grouped(version?.rules ?? [])
  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex min-w-0 items-start gap-1">
          <button
            type="button"
            ref={handleRef}
            className="strategy-drag"
            aria-label={`拖动「${strategy.name}」调整位置`}
            {...handleProps}
          >
            <GripVertical aria-hidden="true" />
          </button>
          <CardTitle>{strategy.name}</CardTitle>
        </div>
        <CardAction className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(strategy)}>
            <SquarePen aria-hidden="true" />
            编辑
          </Button>
          <Button type="button" variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(strategy)}>
            <Trash2 aria-hidden="true" />
            删除
          </Button>
        </CardAction>
      </CardHeader>
      {groups.length > 0 ? (
        <CardContent className="flex flex-col gap-3">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="font-medium">{group.title}</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {group.bodies.map((body, index) => <li key={`${group.title}-${index}`}>{body}</li>)}
              </ul>
            </div>
          ))}
        </CardContent>
      ) : null}
    </Card>
  )
}

function grouped(rules: StrategyRule[]): { title: string; bodies: string[] }[] {
  const groups: { title: string; bodies: string[] }[] = []
  for (const rule of rules) {
    const existing = groups.find((group) => group.title === rule.title)
    if (existing) existing.bodies.push(rule.body)
    else groups.push({ title: rule.title, bodies: [rule.body] })
  }
  return groups
}

function StrategyDialog({
  open,
  strategy,
  version,
  onClose,
}: {
  open: boolean
  strategy?: Strategy
  version?: StrategyVersion
  onClose: () => void
}) {
  const desk = useDesk()
  const [name, setName] = useState(strategy?.name ?? '')
  const [entries, setEntries] = useState<Line[]>(() => linesFor(version?.rules ?? [], '入场条件'))
  const [stops, setStops] = useState<Line[]>(() => linesFor(version?.rules ?? [], '止损'))
  const [targets, setTargets] = useState<Line[]>(() => linesFor(version?.rules ?? [], '止盈'))
  const [saving, setSaving] = useState(false)
  const busy = saving || desk.pending
  useEffect(() => {
    if (!open) return
    const rules = version?.rules ?? []
    setName(strategy?.name ?? '')
    setEntries(linesFor(rules, '入场条件'))
    setStops(linesFor(rules, '止损'))
    setTargets(linesFor(rules, '止盈'))
    setSaving(false)
  }, [open, strategy?.id, version?.id])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const entryBodies = filled(entries)
    const stopBodies = filled(stops)
    const targetBodies = filled(targets)
    markGroup(form, 'entry', entryBodies.length > 0, '至少写一条入场条件。')
    markGroup(form, 'stop', stopBodies.length > 0, '至少写一条止损。')
    if (!form.checkValidity()) {
      form.reportValidity()
      return
    }
    const now = new Date().toISOString()
    const next: Strategy = {
      id: strategy?.id ?? crypto.randomUUID(),
      name: name.trim(),
      status: strategy?.status ?? 'active',
      summary: strategy?.summary ?? '',
      marketNote: strategy?.marketNote ?? '',
      currentVersion: strategy?.currentVersion ?? 'v1.0',
      createdAt: strategy?.createdAt ?? now,
      updatedAt: now,
      sortOrder: strategy?.sortOrder ?? frontOrder(desk.ledger.strategies),
    }
    const rules: StrategyRule[] = [
      ...entryBodies.map((body) => ({ title: '入场条件', body })),
      ...stopBodies.map((body) => ({ title: '止损', body })),
      ...targetBodies.map((body) => ({ title: '止盈', body })),
    ]
    setSaving(true)
    try {
      await desk.saveStrategy(next)
      await desk.saveVersion({
        id: version?.id ?? crypto.randomUUID(),
        strategyId: next.id,
        versionLabel: next.currentVersion,
        changeNote: version?.changeNote ?? '初版',
        rules,
        createdAt: version?.createdAt ?? now,
      })
      onClose()
    } catch {
      // The desk already shows the save error.
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-xl"
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{strategy ? '编辑策略' : '新建策略'}</DialogTitle>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          noValidate
          onSubmit={(event) => void submit(event)}
          onInput={(event) => {
            const target = event.target
            if (target instanceof HTMLInputElement && (target.name === 'entry' || target.name === 'stop')) {
              clearGroup(event.currentTarget, target.name)
            }
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <Field>
            <FieldLabel htmlFor="s-name">名称</FieldLabel>
            <Input id="s-name" name="s-name" required value={name} placeholder="例如：突破回踩" disabled={busy} onChange={(event) => setName(event.target.value)} />
          </Field>
          <RuleLines id="entry" label="入场条件" lines={entries} disabled={busy} onChange={setEntries} />
          <RuleLines id="stop" label="止损" lines={stops} disabled={busy} onChange={setStops} />
          <RuleLines id="target" label="止盈" lines={targets} disabled={busy} onChange={setTargets} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner aria-hidden="true" /> : null}
              {busy ? '正在保存…' : '保存策略'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RuleLines({
  id,
  label,
  lines,
  disabled,
  onChange,
}: {
  id: string
  label: string
  lines: Line[]
  disabled: boolean
  onChange: (lines: Line[]) => void
}) {
  const [leavingLine, setLeavingLine] = useState<string | null>(null)
  async function removeLine(lineId: string) {
    const node = document.querySelector(`[data-line-id="${lineId}"]`)
    flushSync(() => setLeavingLine(lineId))
    await waitForMotion(node)
    onChange(lines.filter((item) => item.id !== lineId))
    setLeavingLine(null)
  }
  return (
    <FieldSet>
      <FieldLegend>{label}</FieldLegend>
      <FieldGroup className="strategy-panel gap-2">
        {lines.map((line, index) => (
          <div key={line.id} data-line-id={line.id} data-leaving={leavingLine === line.id ? '' : undefined} className="strategy-line flex items-center gap-2">
            <FieldLabel htmlFor={`${id}-${line.id}`} className="sr-only">{label} {index + 1}</FieldLabel>
            <Input
              id={`${id}-${line.id}`}
              name={id}
              value={line.text}
              placeholder={`${label} ${index + 1}`}
              disabled={disabled}
              onChange={(event) => onChange(lines.map((item) => item.id === line.id ? { ...item, text: event.target.value } : item))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={`删除${label} ${index + 1}`}
              disabled={disabled || lines.length === 1 || leavingLine !== null}
              onClick={() => void removeLine(line.id)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-fit" disabled={disabled} onClick={() => onChange([...lines, blankLine()])}>
          <Plus aria-hidden="true" />
          添加{label}
        </Button>
      </FieldGroup>
    </FieldSet>
  )
}

function blankLine(): Line {
  return { id: crypto.randomUUID(), text: '' }
}

/** Keeps one empty row when a strategy has no lines of this kind. */
function linesFor(rules: StrategyRule[], title: string): Line[] {
  const lines = rules.filter((rule) => rule.title === title).map((rule) => ({ id: crypto.randomUUID(), text: rule.body }))
  return lines.length > 0 ? lines : [blankLine()]
}

function filled(lines: Line[]): string[] {
  return lines.map((line) => line.text.trim()).filter((text) => text.length > 0)
}

function markGroup(form: HTMLFormElement, name: string, ok: boolean, message: string) {
  const inputs = groupInputs(form, name)
  for (const input of inputs) input.setCustomValidity('')
  if (!ok && inputs[0]) inputs[0].setCustomValidity(message)
}

/**
 * Drops a group error as soon as the user edits any line in that group.
 * @param form - Strategy form that owns the inputs
 * @param name - Shared input name, `entry` or `stop`
 */
function clearGroup(form: HTMLFormElement, name: string) {
  for (const input of groupInputs(form, name)) input.setCustomValidity('')
}

/**
 * Collects the text inputs that share one strategy rule name.
 * @param form - Strategy form that owns the inputs
 * @param name - Shared input name
 * @returns Inputs in document order
 */
function groupInputs(form: HTMLFormElement, name: string): HTMLInputElement[] {
  const field = form.elements.namedItem(name)
  const nodes = field instanceof RadioNodeList ? [...field] : field ? [field] : []
  return nodes.filter((node): node is HTMLInputElement => node instanceof HTMLInputElement)
}

/**
 * Orders strategies by sort order, then by the time they were last saved.
 * @param strategies - Strategies from the ledger
 * @param order - Temporary ids while a drag is being saved
 * @returns Strategies in display order
 */
function orderStrategies(strategies: Strategy[], order: string[] | null): Strategy[] {
  const ranked = strategies.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || b.updatedAt.localeCompare(a.updatedAt))
  if (!order || order.length === 0) return ranked
  const remaining = new Map(ranked.map((strategy) => [strategy.id, strategy]))
  const placed: Strategy[] = []
  for (const id of order) {
    const strategy = remaining.get(id)
    if (!strategy) continue
    placed.push(strategy)
    remaining.delete(id)
  }
  return [...placed, ...remaining.values()]
}

/**
 * Places a new card in front of the current order.
 * @param strategies - Strategies already on the desk
 * @returns A sort order smaller than every saved card
 */
function frontOrder(strategies: Strategy[]): number {
  if (strategies.length === 0) return 0
  return Math.min(...strategies.map((strategy) => strategy.sortOrder ?? 0)) - 1
}

/**
 * Reads a card order left in this browser before order moved to the ledger.
 * @returns Saved strategy ids, or null when none are stored
 */
function readOrder(): string[] | null {
  try {
    const raw = localStorage.getItem(ORDER_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return parsed.filter((id): id is string => typeof id === 'string')
  } catch {
    return null
  }
}

/**
 * Fades a card out, then removes it from the ledger.
 * @param id - Strategy about to leave the list
 * @param setLeavingId - Marks the card that should play the exit
 * @param remove - Deletes the strategy after the exit finishes
 */
async function leaveThenDelete(id: string, setLeavingId: (id: string | null) => void, remove: () => Promise<void>) {
  flushSync(() => setLeavingId(id))
  await waitForMotion(document.querySelector(`[data-strategy-id="${id}"]`))
  try {
    await remove()
  } finally {
    setLeavingId(null)
  }
}

/**
 * Waits until the element's motion finishes, or returns at once when none runs.
 * @param element - Node whose enter or exit should complete
 */
async function waitForMotion(element: Element | null) {
  if (!element) return
  await new Promise((resolve) => requestAnimationFrame(resolve))
  const animations = element.getAnimations()
  if (animations.length === 0) return
  await Promise.race([
    Promise.allSettled(animations.map((animation) => animation.finished)),
    new Promise((resolve) => setTimeout(resolve, 400)),
  ])
}
