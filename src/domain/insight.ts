import type { Insight } from '@/domain/types'

/** Highest importance a reflection can carry. */
export const INSIGHT_IMPORTANCE_MAX = 100

/**
 * Keeps an importance value inside 0–100.
 * @param value - Raw number from the form or a stored row
 * @returns An integer from 0 to 100
 */
export function clampImportance(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return 0
  return Math.min(INSIGHT_IMPORTANCE_MAX, Math.max(0, Math.round(parsed)))
}

/**
 * Passage shown on a card. Older list rows become a Markdown list.
 * @param insight - Reflection body and any leftover list lines
 * @returns Markdown source for the card and the editor
 */
export function insightPassage(insight: Pick<Insight, 'body' | 'items'>): string {
  const body = insight.body.trim()
  if (body) return body
  return insight.items
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .map((item) => `- ${item}`)
    .join('\n')
}

/**
 * Fills fields that older saved reflections may not have.
 * @param insight - Reflection loaded from the ledger
 * @returns The same reflection with a safe importance
 */
export function normalizeInsight(insight: Insight): Insight {
  return {
    ...insight,
    items: Array.isArray(insight.items) ? insight.items : [],
    body: insight.body ?? '',
    importance: clampImportance(insight.importance),
  }
}
