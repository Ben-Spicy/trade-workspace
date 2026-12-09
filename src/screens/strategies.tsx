'use client'

import { useState, type FormEvent } from 'react'
import { Plus, SquarePen, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { DeskLoading, PageHead } from '@/components/shell'
import type { Strategy, StrategyRule } from '@/domain/types'
import { useDesk } from '@/state/desk'

interface Line {
  id: string
  text: string
}

/** Strategies stay written down. Their results are counted from linked trades. */
export function StrategiesPage() {
  const desk = useDesk()
  const [creating, setCreating] = useState(false)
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
            <EmptyDescription>先写清入场、止损和止盈。关联的交易会自己算出结果。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquarePen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>策略写在新建里</EmptyTitle>
            <EmptyDescription>已有 {desk.ledger.strategies.length} 条策略。要再写一条，从右上角开始。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {creating ? <StrategyDialog onClose={() => setCreating(false)} /> : null}
    </>
  )
}

function StrategyDialog({ onClose }: { onClose: () => void }) {
  const desk = useDesk()
  const [name, setName] = useState('')
  const [entries, setEntries] = useState<Line[]>([blankLine()])
  const [stops, setStops] = useState<Line[]>([blankLine()])
  const [targets, setTargets] = useState<Line[]>([blankLine()])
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
    const strategy: Strategy = {
      id: crypto.randomUUID(),
      name: name.trim(),
      status: 'active',
      summary: '',
      marketNote: '',
      currentVersion: 'v1.0',
      createdAt: now,
      updatedAt: now,
    }
    const rules: StrategyRule[] = [
      ...entryBodies.map((body) => ({ title: '入场条件', body })),
      ...stopBodies.map((body) => ({ title: '止损', body })),
      ...targetBodies.map((body) => ({ title: '止盈', body })),
    ]
    await desk.saveStrategy(strategy)
    await desk.saveVersion({
      id: crypto.randomUUID(),
      strategyId: strategy.id,
      versionLabel: strategy.currentVersion,
      changeNote: '初版',
      rules,
      createdAt: now,
    })
    onClose()
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>新建策略</DialogTitle>
          <DialogDescription>每条条件单独一行，可以继续添加或删掉。</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <Field>
            <FieldLabel htmlFor="s-name">名称</FieldLabel>
            <Input id="s-name" name="s-name" required value={name} onChange={(event) => setName(event.target.value)} />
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

function filled(lines: Line[]): string[] {
  return lines.map((line) => line.text.trim()).filter((text) => text.length > 0)
}

function markGroup(form: HTMLFormElement, name: string, ok: boolean, message: string) {
  const field = form.elements.namedItem(name)
  const input = field instanceof RadioNodeList ? field[0] : field
  if (input instanceof HTMLInputElement) input.setCustomValidity(ok ? '' : message)
}
