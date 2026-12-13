'use client'

import { useState, type FormEvent } from 'react'
import { Lightbulb, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog, DeskLoading, PageHead } from '@/components/shell'
import type { Insight } from '@/domain/types'
import { useDesk } from '@/state/desk'

interface Line {
  id: string
  text: string
}

/** Reflections written as a list of lines or one passage. */
export function InsightsPage() {
  const desk = useDesk()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Insight | null>(null)
  const [removing, setRemoving] = useState<Insight | null>(null)
  const insights = desk.ledger.insights.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  if (!desk.ready) return <DeskLoading />
  return (
    <>
      <PageHead
        title="思想感悟"
        actions={(
          <Button onClick={() => setCreating(true)}>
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
        <ul className="grid w-full min-w-0 gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]" aria-label="思想感悟">
          {insights.map((insight) => (
            <li key={insight.id} className="min-w-0">
              <InsightCard insight={insight} onEdit={setEditing} onDelete={setRemoving} />
            </li>
          ))}
        </ul>
      )}
      {creating ? <InsightDialog onClose={() => setCreating(false)} /> : null}
      {editing ? <InsightDialog insight={editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title="删除这条思想感悟？"
          body={`「${removing.name}」会从账本里去掉，不能恢复。`}
          confirmLabel="删除"
          onResult={(confirmed) => {
            const id = removing.id
            setRemoving(null)
            if (confirmed) void desk.deleteInsight(id)
          }}
        />
      ) : null}
    </>
  )
}

function InsightCard({ insight, onEdit, onDelete }: { insight: Insight; onEdit: (insight: Insight) => void; onDelete: (insight: Insight) => void }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>{insight.name}</CardTitle>
        <CardAction className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(insight)}>修改</Button>
          <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(insight)}>删除</Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {insight.kind === 'list' ? (
          <ul className="list-disc pl-5 text-sm text-muted-foreground">
            {insight.items.map((item, index) => <li key={`${insight.id}-${index}`}>{item}</li>)}
          </ul>
        ) : (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{insight.body}</p>
        )}
      </CardContent>
    </Card>
  )
}

function InsightDialog({ insight, onClose }: { insight?: Insight; onClose: () => void }) {
  const desk = useDesk()
  const [name, setName] = useState(insight?.name ?? '')
  const [kind, setKind] = useState<'list' | 'text'>(insight?.kind ?? 'list')
  const [lines, setLines] = useState<Line[]>(() => linesFrom(insight?.items ?? []))
  const [body, setBody] = useState(insight?.body ?? '')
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
    await desk.saveInsight({
      id: insight?.id ?? crypto.randomUUID(),
      name: name.trim(),
      kind,
      items,
      body: body.trim(),
      createdAt: insight?.createdAt ?? now,
      updatedAt: now,
    })
    onClose()
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent
        className="sm:max-w-xl"
        aria-describedby={undefined}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{insight ? '修改思想感悟' : '新建思想感悟'}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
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
            <FieldGroup className="gap-2">
              {lines.map((line, index) => (
                <div key={line.id} className="flex items-center gap-2">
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
                    disabled={lines.length === 1}
                    onClick={() => setLines(lines.filter((item) => item.id !== line.id))}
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
            <Field>
              <FieldLabel htmlFor="insight-body">正文</FieldLabel>
              <Textarea id="insight-body" name="insight-body" required value={body} placeholder="写下来" className="max-h-[16lh] min-h-[6lh] w-full" onChange={(event) => setBody(event.target.value)} />
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>取消</Button>
            <Button type="submit" disabled={desk.pending}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function linesFrom(items: string[]): Line[] {
  const lines = items.map((text) => ({ id: crypto.randomUUID(), text }))
  return lines.length > 0 ? lines : [{ id: crypto.randomUUID(), text: '' }]
}

function markFirst(form: HTMLFormElement, name: string, ok: boolean, message: string) {
  const field = form.elements.namedItem(name)
  const input = field instanceof RadioNodeList ? field[0] : field
  if (input instanceof HTMLInputElement) input.setCustomValidity(ok ? '' : message)
}
