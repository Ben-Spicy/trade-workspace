import type {
  Account,
  DisciplineRule,
  Insight,
  ResearchNote,
  Review,
  Strategy,
  StrategyVersion,
  Trade,
} from '@/domain/types'
import {
  deleteAccount,
  deleteInsight,
  deleteNote,
  deleteRule,
  deleteStrategy,
  deleteTrade,
  saveAccount,
  saveInsight,
  saveNote,
  saveReview,
  saveRule,
  saveStrategy,
  saveTrade,
  saveVersion,
} from '@/data/cloud'
import { HttpError } from '@/server/http'
import { sessionClient } from '@/server/supabase'

/**
 * Inserts or updates one ledger row. The kind selects the table.
 * @param kind - Route segment: accounts, strategies, versions, notes, trades, reviews, or rules
 * @param body - The row, already parsed from JSON
 * @throws When the kind is unknown or Supabase rejects the write
 */
export async function saveRecord(kind: string, body: unknown): Promise<void> {
  const supabase = await sessionClient()
  switch (kind) {
    case 'accounts':
      await saveAccount(supabase, body as Account)
      return
    case 'strategies':
      await saveStrategy(supabase, body as Strategy)
      return
    case 'versions':
      await saveVersion(supabase, body as StrategyVersion)
      return
    case 'notes':
      await saveNote(supabase, body as ResearchNote)
      return
    case 'trades':
      await saveTrade(supabase, body as Trade)
      return
    case 'reviews':
      await saveReview(supabase, body as Review)
      return
    case 'rules':
      await saveRule(supabase, body as DisciplineRule)
      return
    case 'insights':
      await saveInsight(supabase, body as Insight)
      return
    default:
      throw new HttpError('没有这个资源', 404)
  }
}

/**
 * Deletes one ledger row. Versions and reviews are removed only by replacing the whole book.
 * @param kind - Route segment
 * @param id - Row id
 * @throws When the kind cannot be deleted or Supabase rejects the delete
 */
export async function deleteRecord(kind: string, id: string): Promise<void> {
  const supabase = await sessionClient()
  switch (kind) {
    case 'accounts':
      await deleteAccount(supabase, id)
      return
    case 'strategies':
      await deleteStrategy(supabase, id)
      return
    case 'notes':
      await deleteNote(supabase, id)
      return
    case 'trades':
      await deleteTrade(supabase, id)
      return
    case 'rules':
      await deleteRule(supabase, id)
      return
    case 'insights':
      await deleteInsight(supabase, id)
      return
    default:
      throw new HttpError('没有这个资源', 404)
  }
}
