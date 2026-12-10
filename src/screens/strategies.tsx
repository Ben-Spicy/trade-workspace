'use client'

import { useState, type FormEvent } from 'react'
import { Plus, SquarePen, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ConfirmDialog, DeskLoading, PageHead } from '@/components/shell'
import type { Strategy, StrategyRule, StrategyVersion } from '@/domain/types'
import { useDesk } from '@/state/desk'

interface Line {
  id: string
  text: string
}

/** Strategies stay written down. Their results are counted from linked trades. */
export function StrategiesPage() {
  const desk = useDesk()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Strategy | null>(null)
  const [removing, setRemoving] = useState<Strategy | null>(null)
  if (!desk.ready) return <DeskLoading />
  return (
    <>
      <PageHead
        title="策略研究"
        lede="把交易方法写清楚，用真实结果检验，而不是凭感觉判断。"
        actions={(
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            新建策略
          </Button>
        )}
      />
      {desk.ledger.strategies.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquarePen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>还没有策略</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid w-full min-w-0 gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]" aria-label="策略">
          {desk.ledger.strategies.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((strategy) => (
            <li key={strategy.id} className="min-w-0">
              <StrategyCard
                strategy={strategy}
                versions={desk.ledger.versions}
                onEdit={setEditing}
                onDelete={setRemoving}
              />
            </li>
          ))}
        </ul>
      )}
      {creating ? <StrategyDialog onClose={() => setCreating(false)} /> : null}
      {editing ? (
        <StrategyDialog
          strategy={editing}
          version={desk.ledger.versions.find((item) => item.strategyId === editing.id && item.versionLabel === editing.currentVersion)}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title="删除这条策略？"
          body={`「${removing.name}」会从账本里去掉，不能恢复。`}
          confirmLabel="删除"
          onResult={(confirmed) => {
            const id = removing.id
            setRemoving(null)
            if (confirmed) void desk.deleteStrategy(id)
          }}
        />
      ) : null}
    </>
  )
}

function StrategyCard({
  strategy,
  versions,
  onEdit,
  onDelete,
}: {
  strategy: Strategy
  versions: StrategyVersion[]
  onEdit: (strategy: Strategy) => void
  onDelete: (strategy: Strategy) => void
}) {
  const version = versions.find((item) => item.strategyId === strategy.id && item.versionLabel === strategy.currentVersion)
  const groups = grouped(version?.rules ?? [])
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>{strategy.name}</CardTitle>
        <CardAction className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(strategy)}>编辑</Button>
          <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(strategy)}>删除</Button>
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

function StrategyDialog({ strategy, version, onClose }: { strategy?: Strategy; version?: StrategyVersion; onClose: () => void }) {
  const desk = useDesk()
  const rules = version?.rules ?? []
  const [name, setName] = useState(strategy?.name ?? '')
  const [entries, setEntries] = useState<Line[]>(() => linesFor(rules, '入场条件'))
  const [stops, setStops] = useState<Line[]>(() => linesFor(rules, '止损'))
  const [targets, setTargets] = useState<Line[]>(() => linesFor(rules, '止盈'))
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
    }
    const rules: StrategyRule[] = [
      ...entryBodies.map((body) => ({ title: '入场条件', body })),
      ...stopBodies.map((body) => ({ title: '止损', body })),
      ...targetBodies.map((body) => ({ title: '止盈', body })),
    ]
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
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent
        className="sm:max-w-xl"
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{strategy ? '编辑策略' : '新建策略'}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <Field>
            <FieldLabel htmlFor="s-name">名称</FieldLabel>
            <Input id="s-name" name="s-name" required value={name} placeholder="例如：突破回踩" onChange={(event) => setName(event.target.value)} />
          </Field>
          <RuleLines id="entry" label="入场条件" lines={entries} onChange={setEntries} />
          <RuleLines id="stop" label="止损" lines={stops} onChange={setStops} />
          <RuleLines id="target" label="止盈" lines={targets} onChange={setTargets} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>取消</Button>
            <Button type="submit">保存策略</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RuleLines({ id, label, lines, onChange }: { id: string; label: string; lines: Line[]; onChange: (lines: Line[]) => void }) {
  return (
    <FieldSet>
      <FieldLegend>{label}</FieldLegend>
      <FieldGroup className="gap-2">
        {lines.map((line, index) => (
          <div key={line.id} className="flex items-center gap-2">
            <FieldLabel htmlFor={`${id}-${line.id}`} className="sr-only">{label} {index + 1}</FieldLabel>
            <Input
              id={`${id}-${line.id}`}
              name={id}
              value={line.text}
              placeholder={`${label} ${index + 1}`}
              onChange={(event) => onChange(lines.map((item) => item.id === line.id ? { ...item, text: event.target.value } : item))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={`删除${label} ${index + 1}`}
              disabled={lines.length === 1}
              onClick={() => onChange(lines.filter((item) => item.id !== line.id))}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange([...lines, blankLine()])}>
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
  const field = form.elements.namedItem(name)
  const input = field instanceof RadioNodeList ? field[0] : field
  if (input instanceof HTMLInputElement) input.setCustomValidity(ok ? '' : message)
}
