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
  sortableKeyboardCoordinates,
  useSortable,
  type SortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Lightbulb, Plus, SquarePen, Trash2 } from 'lucide-react'
import { InsightMarkdown } from '@/components/insight-markdown'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog, DeskLoading, PageHead } from '@/components/shell'
import type { Insight } from '@/domain/types'
import { useDesk } from '@/state/desk'

interface Line {
  id: string
  text: string
}

const ORDER_KEY = 'trade-desk-insight-order'

/** Slides a card into the next slot and keeps its own height. */
const insightSortingStrategy: SortingStrategy = ({ rects, activeIndex, overIndex, index }) => {
  const rect = rects[index]
  const next = arrayMove(rects, activeIndex, overIndex)[index]
  if (!rect || !next) return null
  return {
    x: next.left - rect.left,
    y: next.top - rect.top,
    scaleX: 1,
    scaleY: 1,
  }
}

/** Reflections written as a list of lines or one passage. */
export function InsightsPage() {
  const desk = useDesk()
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorInsight, setEditorInsight] = useState<Insight | undefined>()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [removing, setRemoving] = useState<Insight | null>(null)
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
  const insights = orderInsights(desk.ledger.insights, order)
  useEffect(() => {
    if (!desk.ready || migrated.current) return
    migrated.current = true
    const saved = readOrder()
    if (!saved) return
    void desk.saveInsightOrder(saved).then(() => localStorage.removeItem(ORDER_KEY)).catch(() => undefined)
  }, [desk.ready, desk])
  useEffect(() => () => {
    if (announceTimer.current !== null) window.clearTimeout(announceTimer.current)
  }, [])
  if (desk.ready && knownIds.current === null) {
    knownIds.current = new Set(insights.map((insight) => insight.id))
  }
  if (knownIds.current) {
    for (const insight of insights) {
      if (!knownIds.current.has(insight.id)) enteringIds.current.add(insight.id)
    }
  }
  useEffect(() => {
    if (!desk.ready || knownIds.current === null) return
    for (const insight of desk.ledger.insights) knownIds.current.add(insight.id)
  }, [desk.ready, desk.ledger.insights])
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
    const ids = insights.map((insight) => insight.id)
    const from = ids.indexOf(String(event.active.id))
    const to = ids.indexOf(String(overId))
    if (from < 0 || to < 0) return
    const next = arrayMove(ids, from, to)
    setOrder(next)
    void desk.saveInsightOrder(next).then(() => setOrder(null)).catch(() => setOrder(null))
    const moved = insights[from]
    if (moved) announce(`「${moved.name}」已移到第 ${to + 1} 位，共 ${next.length} 条`)
  }
  if (!desk.ready) return <DeskLoading />
  return (
    <>
      <PageHead
        title="思想感悟"
        actions={(
          <Button onClick={() => {
            setEditorInsight(undefined)
            setEditorOpen(true)
          }}>
            <Plus aria-hidden="true" />
            新建
          </Button>
        )}
      />
      {insights.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Lightbulb aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>还没有思想感悟</EmptyTitle>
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
          <SortableContext items={insights.map((insight) => insight.id)} strategy={insightSortingStrategy}>
            <ul
              className="insight-board w-full min-w-0"
              aria-label="思想感悟"
              data-dragging={dragging ? '' : undefined}
            >
              {insights.map((insight) => (
                <SortableInsight
                  key={insight.id}
                  insight={insight}
                  entering={enteringIds.current.has(insight.id)}
                  leaving={leavingId === insight.id}
                  onEdit={(next) => {
                    setEditorInsight(next)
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
      <p className="insight-status" role="status">{status}</p>
      <InsightDialog
        open={editorOpen}
        insight={editorInsight}
        onClose={() => setEditorOpen(false)}
      />
      <ConfirmDialog
        open={confirmOpen}
        title="删除这条思想感悟？"
        body={`「${removing?.name ?? ''}」会从账本里去掉，不能恢复。`}
        confirmLabel="删除"
        onResult={(confirmed) => {
          const id = removing?.id
          setConfirmOpen(false)
          if (!confirmed || !id) return
          void leaveThenDelete(id, setLeavingId, async () => {
            await desk.deleteInsight(id)
          })
        }}
      />
    </>
  )
}

function SortableInsight({
  insight,
  entering,
  leaving,
  onEdit,
  onDelete,
}: {
  insight: Insight
  entering: boolean
  leaving: boolean
  onEdit: (insight: Insight) => void
  onDelete: (insight: Insight) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: insight.id })
  return (
    <li
      ref={setNodeRef}
      data-insight-id={insight.id}
      data-enter={entering ? '' : undefined}
      data-leaving={leaving ? '' : undefined}
      data-dragging={isDragging ? '' : undefined}
      className="insight-card min-w-0"
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <InsightCard
        insight={insight}
        handleRef={setActivatorNodeRef}
        handleProps={{ ...attributes, ...listeners }}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </li>
  )
}

function InsightCard({
  insight,
  handleRef,
  handleProps,
  onEdit,
  onDelete,
}: {
  insight: Insight
  handleRef: (node: HTMLElement | null) => void
  handleProps: Record<string, unknown>
  onEdit: (insight: Insight) => void
  onDelete: (insight: Insight) => void
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-start gap-1">
          <button
            type="button"
            ref={handleRef}
            className="insight-drag"
            aria-label={`拖动「${insight.name}」调整位置`}
            {...handleProps}
          >
            <GripVertical aria-hidden="true" />
          </button>
          <CardTitle>{insight.name}</CardTitle>
        </div>
        <CardAction className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(insight)}>
            <SquarePen aria-hidden="true" />
            修改
          </Button>
          <Button type="button" variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(insight)}>
            <Trash2 aria-hidden="true" />
            删除
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {insight.kind === 'list' ? (
          <ul className="list-disc pl-5 text-sm text-muted-foreground">
            {insight.items.map((item, index) => <li key={`${insight.id}-${index}`}>{item}</li>)}
          </ul>
        ) : (
          <InsightMarkdown source={insight.body} />
        )}
      </CardContent>
    </Card>
  )
}

function InsightDialog({ open, insight, onClose }: { open: boolean; insight?: Insight; onClose: () => void }) {
  const desk = useDesk()
  const [name, setName] = useState(insight?.name ?? '')
  const [kind, setKind] = useState<'list' | 'text'>(insight?.kind ?? 'list')
  const [lines, setLines] = useState<Line[]>(() => linesFrom(insight?.items ?? []))
  const [body, setBody] = useState(insight?.body ?? '')
  const [saving, setSaving] = useState(false)
  const [leavingLine, setLeavingLine] = useState<string | null>(null)
  const busy = saving || desk.pending
  useEffect(() => {
    if (!open) return
    setName(insight?.name ?? '')
    setKind(insight?.kind ?? 'list')
    setLines(linesFrom(insight?.items ?? []))
    setBody(insight?.body ?? '')
    setSaving(false)
    setLeavingLine(null)
  }, [open, insight?.id])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const items = lines.map((line) => line.text.trim()).filter((text) => text.length > 0)
    if (kind === 'list') markFirst(form, 'insight-line', items.length > 0, '至少写一条。')
    if (!form.checkValidity()) {
      form.reportValidity()
      return
    }
    const now = new Date().toISOString()
    setSaving(true)
    try {
      await desk.saveInsight({
        id: insight?.id ?? crypto.randomUUID(),
        name: name.trim(),
        kind,
        items,
        body: body.trim(),
        createdAt: insight?.createdAt ?? now,
        updatedAt: now,
        sortOrder: insight?.sortOrder ?? frontOrder(desk.ledger.insights),
      })
      onClose()
    } catch {
      // The desk already shows the save error.
    } finally {
      setSaving(false)
    }
  }
  async function removeLine(id: string) {
    const node = document.querySelector(`[data-line-id="${id}"]`)
    flushSync(() => setLeavingLine(id))
    await waitForMotion(node)
    setLines((current) => current.filter((item) => item.id !== id))
    setLeavingLine(null)
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-xl"
        aria-describedby={undefined}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{insight ? '修改思想感悟' : '新建思想感悟'}</DialogTitle>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          noValidate
          onSubmit={(event) => void submit(event)}
          onInput={(event) => {
            const target = event.target
            if (target instanceof HTMLInputElement && target.name === 'insight-line') {
              for (const input of event.currentTarget.querySelectorAll('input[name="insight-line"]')) {
                if (input instanceof HTMLInputElement) input.setCustomValidity('')
              }
            }
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <Field>
            <FieldLabel htmlFor="insight-name">名称</FieldLabel>
            <Input id="insight-name" name="insight-name" required value={name} placeholder="例如：少做逆势" onChange={(event) => setName(event.target.value)} />
          </Field>
          <FieldSet>
            <FieldLegend variant="label">写法</FieldLegend>
            <RadioGroup name="insight-kind" value={kind} onValueChange={(next) => setKind(next === 'text' ? 'text' : 'list')} className="flex flex-row gap-4">
              <div className="flex items-center gap-2">
                <RadioGroupItem value="list" id="insight-kind-list" />
                <Label htmlFor="insight-kind-list">列表</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="text" id="insight-kind-text" />
                <Label htmlFor="insight-kind-text">正文</Label>
              </div>
            </RadioGroup>
          </FieldSet>
          {kind === 'list' ? (
            <FieldGroup key="list" className="insight-panel gap-2">
              {lines.map((line, index) => (
                <div key={line.id} data-line-id={line.id} data-leaving={leavingLine === line.id ? '' : undefined} className="insight-line flex items-center gap-2">
                  <FieldLabel htmlFor={`insight-line-${line.id}`} className="sr-only">第 {index + 1} 条</FieldLabel>
                  <Input
                    id={`insight-line-${line.id}`}
                    name="insight-line"
                    value={line.text}
                    placeholder={`第 ${index + 1} 条`}
                    onChange={(event) => setLines(lines.map((item) => item.id === line.id ? { ...item, text: event.target.value } : item))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`删除第 ${index + 1} 条`}
                    disabled={lines.length === 1 || leavingLine !== null}
                    onClick={() => void removeLine(line.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setLines([...lines, { id: crypto.randomUUID(), text: '' }])}>
                <Plus aria-hidden="true" />
                新增
              </Button>
            </FieldGroup>
          ) : (
            <div key="text" className="insight-panel flex flex-col gap-4">
              <Field>
                <FieldLabel htmlFor="insight-body">正文</FieldLabel>
                <Textarea id="insight-body" name="insight-body" required value={body} placeholder="支持 Markdown" className="max-h-[16lh] min-h-[6lh] w-full" disabled={busy} onChange={(event) => setBody(event.target.value)} />
              </Field>
              {body.trim() ? (
                <div className="rounded-lg border border-border px-3 py-2">
                  <p className="mb-2 text-xs text-muted-foreground">预览</p>
                  <InsightMarkdown source={body} />
                </div>
              ) : null}
            </div>
          )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner aria-hidden="true" /> : null}
              {busy ? '正在保存…' : '保存'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Orders insights by sort order, then by the time they were last saved.
 * @param insights - Reflections from the ledger
 * @param order - Temporary ids while a drag is being saved
 * @returns Insights in display order
 */
function orderInsights(insights: Insight[], order: string[] | null): Insight[] {
  const ranked = insights.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || b.updatedAt.localeCompare(a.updatedAt))
  if (!order || order.length === 0) return ranked
  const remaining = new Map(ranked.map((insight) => [insight.id, insight]))
  const placed: Insight[] = []
  for (const id of order) {
    const insight = remaining.get(id)
    if (!insight) continue
    placed.push(insight)
    remaining.delete(id)
  }
  return [...placed, ...remaining.values()]
}

/**
 * Places a new card in front of the current order.
 * @param insights - Reflections already on the desk
 * @returns A sort order smaller than every saved card
 */
function frontOrder(insights: Insight[]): number {
  if (insights.length === 0) return 0
  return Math.min(...insights.map((insight) => insight.sortOrder ?? 0)) - 1
}

/**
 * Reads a card order left in this browser before order moved to the ledger.
 * @returns Saved insight ids, or null when none are stored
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

function linesFrom(items: string[]): Line[] {
  const lines = items.map((text) => ({ id: crypto.randomUUID(), text }))
  return lines.length > 0 ? lines : [{ id: crypto.randomUUID(), text: '' }]
}

function markFirst(form: HTMLFormElement, name: string, ok: boolean, message: string) {
  const field = form.elements.namedItem(name)
  const nodes = field instanceof RadioNodeList ? [...field] : field ? [field] : []
  const inputs = nodes.filter((node): node is HTMLInputElement => node instanceof HTMLInputElement)
  for (const input of inputs) input.setCustomValidity('')
  if (!ok && inputs[0]) inputs[0].setCustomValidity(message)
}

/**
 * Fades a card out, then removes it from the ledger.
 * @param id - Insight about to leave the list
 * @param setLeavingId - Marks the card that should play the exit
 * @param remove - Deletes the insight after the exit finishes
 */
async function leaveThenDelete(id: string, setLeavingId: (id: string | null) => void, remove: () => Promise<void>) {
  flushSync(() => setLeavingId(id))
  await waitForMotion(document.querySelector(`[data-insight-id="${id}"]`))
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
