import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  Account,
  Attachment,
  DisciplineRule,
  Insight,
  Ledger,
  ResearchNote,
  Review,
  Settings,
  Strategy,
  StrategyVersion,
  Trade,
} from '@/domain/types'
import { clampImportance } from '@/domain/insight'
import { attachmentPhase, compareAttachments, EMPTY_SETTINGS } from '@/domain/types'
import type { CloudConfig, FileLink, LedgerStore } from '@/data/contracts'

let cloudClient: { url: string; key: string; client: SupabaseClient } | null = null

/**
 * Supabase client for one project. Reuses the same client when the url and key match.
 * @param config - Project url and publishable key
 * @returns A client that does not persist a browser session
 */
export function clientFor(config: CloudConfig): SupabaseClient {
  if (cloudClient && cloudClient.url === config.url && cloudClient.key === config.key) return cloudClient.client
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  cloudClient = { url: config.url, key: config.key, client }
  return client
}

/**
 * Browser store that talks to Supabase directly. Used when the project is not the one in `.env`.
 * @param config - Project url and publishable key
 * @returns The cloud ledger store
 */
export function createCloudStore(config: CloudConfig): LedgerStore {
  const supabase = clientFor(config)
  return {
    kind: 'supabase',
    load: () => loadLedger(supabase),
    saveSettings: (settings) => saveSettings(supabase, settings),
    saveAccount: (account) => saveAccount(supabase, account),
    deleteAccount: (id) => deleteAccount(supabase, id),
    saveStrategy: (strategy) => saveStrategy(supabase, strategy),
    deleteStrategy: (id) => deleteStrategy(supabase, id),
    saveVersion: (version) => saveVersion(supabase, version),
    saveNote: (note) => saveNote(supabase, note),
    deleteNote: (id) => deleteNote(supabase, id),
    saveTrade: (trade) => saveTrade(supabase, trade),
    deleteTrade: (id) => deleteTrade(supabase, id),
    saveReview: (review) => saveReview(supabase, review),
    saveRule: (rule) => saveRule(supabase, rule),
    deleteRule: (id) => deleteRule(supabase, id),
    saveInsight: (insight) => saveInsight(supabase, insight),
    deleteInsight: (id) => deleteInsight(supabase, id),
    saveStrategyOrder: (ids) => saveCardOrder(supabase, 'strategies', ids),
    saveInsightOrder: (ids) => saveCardOrder(supabase, 'insights', ids),
    addFiles: (files, link) => uploadFiles(supabase, files, link),
    renameAttachment: (id, fileName) => renameAttachment(supabase, id, fileName),
    saveAttachmentOrder: (ids) => saveAttachmentOrder(supabase, ids),
    deleteAttachment: (attachment) => removeAttachment(supabase, attachment.id),
    fileUrl: (attachment) => signedFileUrl(supabase, attachment.id),
    replaceAll: (ledger) => replaceLedger(supabase, ledger),
  }
}

/**
 * Reads every table into one ledger.
 * @param supabase - Project client
 * @returns The current ledger
 * @throws When a select is rejected
 */
export async function loadLedger(supabase: SupabaseClient): Promise<Ledger> {
  const [accounts, settings, strategies, versions, notes, trades, reviews, attachments, rules, insights] = await Promise.all([
    supabase.from('accounts').select('*'),
    loadSettings(supabase),
    supabase.from('strategies').select('*'),
    supabase.from('strategy_versions').select('*'),
    supabase.from('research_notes').select('*'),
    supabase.from('trades').select('*'),
    supabase.from('reviews').select('*'),
    supabase.from('attachments').select('*'),
    supabase.from('discipline_rules').select('*'),
    supabase.from('insights').select('*'),
  ])
  const failed = [accounts, settings, strategies, versions, notes, trades, reviews, attachments, rules].find((result) => result.error)
  if (failed?.error) throw new Error(failed.error.message)
  return {
    accounts: (accounts.data ?? []).map(accountFromRow),
    settings: settings.data ? settingsFromRow(settings.data) : { ...EMPTY_SETTINGS },
    strategies: (strategies.data ?? []).map(strategyFromRow),
    versions: (versions.data ?? []).map(versionFromRow),
    notes: (notes.data ?? []).map(noteFromRow),
    trades: (trades.data ?? []).map(tradeFromRow),
    reviews: (reviews.data ?? []).map(reviewFromRow),
    attachments: (attachments.data ?? []).map(attachmentFromRow).sort(compareAttachments),
    rules: (rules.data ?? []).map(ruleFromRow),
    insights: insights.error ? [] : (insights.data ?? []).map(insightFromRow),
  }
}

/** @param supabase - Project client @param settings - Desk settings @throws When the upsert is rejected */
export async function saveSettings(supabase: SupabaseClient, settings: Settings): Promise<void> {
  const row = settingsToRow(settings)
  const first = await supabase.from('settings').upsert(row)
  if (!first.error) return
  const { data } = await supabase.auth.getUser()
  if (!data.user) throw new Error(first.error.message)
  const { id: _id, ...rest } = row
  const { error } = await supabase.from('settings').upsert({ ...rest, user_id: data.user.id }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
}

/**
 * Reads the settings row. Older projects keep a single id of 1; owned rows use the signed-in user.
 * @param supabase - Project client
 * @returns The settings query result
 */
async function loadSettings(supabase: SupabaseClient) {
  const byId = await supabase.from('settings').select('*').eq('id', 1).maybeSingle()
  if (!byId.error) return byId
  return supabase.from('settings').select('*').maybeSingle()
}

/** @param supabase - Project client @param account - Account to insert or update @throws When the upsert is rejected */
export async function saveAccount(supabase: SupabaseClient, account: Account): Promise<void> {
  const { error } = await supabase.from('accounts').upsert(accountToRow(account))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param id - Account id @throws When the delete is rejected */
export async function deleteAccount(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('accounts').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param strategy - Strategy to insert or update @throws When the upsert is rejected */
export async function saveStrategy(supabase: SupabaseClient, strategy: Strategy): Promise<void> {
  const row = strategyToRow(strategy)
  const first = await supabase.from('strategies').upsert(row)
  if (!first.error) return
  if (!first.error.message.includes('sort_order')) throw new Error(first.error.message)
  const { sort_order: _sortOrder, ...rest } = row
  const { error } = await supabase.from('strategies').upsert(rest)
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param id - Strategy id @throws When the delete is rejected */
export async function deleteStrategy(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('strategies').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param version - Strategy version to insert or update @throws When the upsert is rejected */
export async function saveVersion(supabase: SupabaseClient, version: StrategyVersion): Promise<void> {
  const { error } = await supabase.from('strategy_versions').upsert(versionToRow(version))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param note - Research note to insert or update @throws When the upsert is rejected */
export async function saveNote(supabase: SupabaseClient, note: ResearchNote): Promise<void> {
  const { error } = await supabase.from('research_notes').upsert(noteToRow(note))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param id - Note id @throws When the delete is rejected */
export async function deleteNote(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('research_notes').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param trade - Trade to insert or update @throws When the upsert is rejected */
export async function saveTrade(supabase: SupabaseClient, trade: Trade): Promise<void> {
  const { error } = await supabase.from('trades').upsert(tradeToRow(trade))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param id - Trade id @throws When the delete is rejected */
export async function deleteTrade(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('trades').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param review - Review to insert or update @throws When the upsert is rejected */
export async function saveReview(supabase: SupabaseClient, review: Review): Promise<void> {
  const { error } = await supabase.from('reviews').upsert(reviewToRow(review))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param rule - Discipline rule to insert or update @throws When the upsert is rejected */
export async function saveRule(supabase: SupabaseClient, rule: DisciplineRule): Promise<void> {
  const { error } = await supabase.from('discipline_rules').upsert(ruleToRow(rule))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param id - Rule id @throws When the delete is rejected */
export async function deleteRule(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('discipline_rules').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** Whether the live insights table already has an importance column. */
let insightImportanceColumn: boolean | null = null

/** @param supabase - Project client @param insight - Reflection to insert or update @throws When the upsert is rejected */
export async function saveInsight(supabase: SupabaseClient, insight: Insight): Promise<void> {
  if (insightImportanceColumn !== false) {
    const { error } = await supabase.from('insights').upsert(insightToRow(insight, true))
    if (!error) {
      insightImportanceColumn = true
      return
    }
    if (!missingImportanceColumn(error.message)) throw new Error(error.message)
    insightImportanceColumn = false
  }
  const { error } = await supabase.from('insights').upsert(insightToRow(insight, false))
  if (error) throw new Error(error.message)
}

/** @param supabase - Project client @param id - Reflection id @throws When the delete is rejected */
export async function deleteInsight(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from('insights').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * Writes card positions. The first id becomes sort order 0.
 * @param supabase - Project client
 * @param table - strategies or insights
 * @param ids - Card ids in display order
 * @throws When an update is rejected
 */
export async function saveCardOrder(supabase: SupabaseClient, table: 'strategies' | 'insights', ids: string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    const { error } = await supabase.from(table).update({ sort_order: index }).eq('id', id)
    if (error) throw new Error(error.message)
  }
}

/**
 * Uploads files into the trade-files bucket and records each one.
 * @param supabase - Project client
 * @param files - Browser or request files
 * @param link - Trade or strategy the files belong to
 * @returns The rows that were inserted
 * @throws When an upload or insert is rejected
 */
export async function uploadFiles(supabase: SupabaseClient, files: File[], link: FileLink): Promise<Attachment[]> {
  const created: Attachment[] = []
  const phase = link.phase === 'exit' ? 'exit' : 'entry'
  let nextOrder = await nextAttachmentOrder(supabase, link, phase)
  for (const file of files) {
    const base = `${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_')}`
    // Exit files keep an `exit/` prefix so they stay distinguishable if the phase column is not on the live table yet.
    const path = phase === 'exit' ? `exit/${base}` : base
    const uploaded = await supabase.storage.from('trade-files').upload(path, file, { contentType: file.type })
    if (uploaded.error) throw new Error(uploaded.error.message)
    const attachment: Attachment = {
      id: crypto.randomUUID(),
      tradeId: link.tradeId ?? null,
      strategyId: link.strategyId ?? null,
      storagePath: path,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      createdAt: new Date().toISOString(),
      phase,
      sortOrder: nextOrder,
    }
    nextOrder += 1
    await insertAttachment(supabase, attachment)
    created.push(attachment)
  }
  return created
}

/**
 * Next display index for a new file on this trade or strategy.
 * @param supabase - Project client
 * @param link - Trade or strategy the file belongs to
 * @param phase - Entry or exit group
 * @returns One past the current highest sort, or the current file count
 */
async function nextAttachmentOrder(supabase: SupabaseClient, link: FileLink, phase: 'entry' | 'exit'): Promise<number> {
  let query = supabase.from('attachments').select('id, created_at, sort_order, storage_path, phase')
  if (link.tradeId) query = query.eq('trade_id', link.tradeId)
  else if (link.strategyId) query = query.eq('strategy_id', link.strategyId)
  const { data, error } = await query
  if (error) {
    const fallback = supabase.from('attachments').select('id')
    const counted = link.tradeId
      ? await fallback.eq('trade_id', link.tradeId)
      : link.strategyId
        ? await fallback.eq('strategy_id', link.strategyId)
        : await fallback
    return counted.data?.length ?? 0
  }
  const rows = (data ?? []).map(attachmentFromRow).filter((item) => attachmentPhase(item) === phase)
  if (rows.length === 0) return 0
  return Math.max(...rows.map((item) => item.sortOrder ?? 0), rows.length - 1) + 1
}

/**
 * Renames one stored file. The bytes stay where they are.
 * @param supabase - Project client
 * @param id - Attachment id
 * @param fileName - Name shown in the trade form
 * @throws When the name is empty or the update is rejected
 */
export async function renameAttachment(supabase: SupabaseClient, id: string, fileName: string): Promise<void> {
  const next = fileName.trim()
  if (!next) throw new Error('文件名不能为空')
  const { error } = await supabase.from('attachments').update({ file_name: next }).eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * Writes display order for the given files.
 * When the live table has no sort_order column yet, the caller keeps the order in this browser.
 * @param supabase - Project client
 * @param ids - Attachment ids in display order
 * @throws When an update is rejected for a reason other than the missing column
 */
export async function saveAttachmentOrder(supabase: SupabaseClient, ids: string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    const { error } = await supabase.from('attachments').update({ sort_order: index }).eq('id', id)
    if (!error) continue
    if (missingSortColumn(error.message)) return
    throw new Error(error.message)
  }
}

/**
 * Removes a file from storage and the attachments table.
 * @param supabase - Project client
 * @param id - Attachment id
 * @throws When the row is missing or a delete is rejected
 */
export async function removeAttachment(supabase: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await supabase.from('attachments').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('找不到这个文件')
  const attachment = attachmentFromRow(data)
  const removed = await supabase.storage.from('trade-files').remove([attachment.storagePath])
  if (removed.error) throw new Error(removed.error.message)
  const deleted = await supabase.from('attachments').delete().eq('id', id)
  if (deleted.error) throw new Error(deleted.error.message)
}

/**
 * Short-lived URL for one stored file.
 * @param supabase - Project client
 * @param id - Attachment id
 * @returns A signed URL, or null when the file is missing
 * @throws When the lookup is rejected
 */
export async function signedFileUrl(supabase: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await supabase.from('attachments').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const attachment = attachmentFromRow(data)
  const signed = await supabase.storage.from('trade-files').createSignedUrl(attachment.storagePath, 60 * 60)
  if (signed.error) return null
  return signed.data.signedUrl
}

/**
 * Replaces the cloud ledger with the given book. Settings are upserted last.
 * @param supabase - Project client
 * @param ledger - The book to write
 * @throws When a delete or insert is rejected
 */
export async function replaceLedger(supabase: SupabaseClient, ledger: Ledger): Promise<void> {
  const tables = ['attachments', 'reviews', 'trades', 'research_notes', 'strategy_versions', 'discipline_rules', 'insights', 'strategies', 'accounts'] as const
  for (const table of tables) {
    const { error } = await supabase.from(table).delete().neq('id', '00000000-0000-0000-0000-000000000000')
    if (error) throw new Error(error.message)
  }
  await insertRows(supabase, 'accounts', ledger.accounts.map(accountToRow))
  await insertRows(supabase, 'strategies', ledger.strategies.map((strategy) => strategyToRow(strategy)))
  await insertRows(supabase, 'strategy_versions', ledger.versions.map(versionToRow))
  await insertRows(supabase, 'research_notes', ledger.notes.map(noteToRow))
  await insertRows(supabase, 'discipline_rules', ledger.rules.map(ruleToRow))
  await insertInsightRows(supabase, ledger.insights)
  await insertRows(supabase, 'trades', ledger.trades.map(tradeToRow))
  await insertRows(supabase, 'reviews', ledger.reviews.map(reviewToRow))
  await insertAttachmentRows(supabase, ledger.attachments)
  await saveSettings(supabase, ledger.settings)
}

async function insertRows(supabase: SupabaseClient, table: string, rows: Record<string, unknown>[]): Promise<void> {
  if (rows.length === 0) return
  const { error } = await supabase.from(table).insert(rows)
  if (error) throw new Error(error.message)
}

function num(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function accountFromRow(row: Record<string, unknown>): Account {
  return {
    id: String(row.id),
    name: String(row.name),
    venue: String(row.venue ?? ''),
    baseCurrency: String(row.base_currency ?? 'USD'),
    startingEquity: num(row.starting_equity),
  }
}

function accountToRow(account: Account): Record<string, unknown> {
  return {
    id: account.id,
    name: account.name,
    venue: account.venue,
    base_currency: account.baseCurrency,
    starting_equity: account.startingEquity,
  }
}

function settingsFromRow(row: Record<string, unknown>): Settings {
  return {
    traderName: String(row.trader_name ?? ''),
    timezone: String(row.timezone ?? 'Asia/Shanghai'),
    riskCapPct: num(row.risk_cap_pct) || 0.5,
    defaultAccountId: row.default_account_id ? String(row.default_account_id) : null,
  }
}

function settingsToRow(settings: Settings): Record<string, unknown> {
  return {
    id: 1,
    trader_name: settings.traderName,
    timezone: settings.timezone,
    risk_cap_pct: settings.riskCapPct,
    default_account_id: settings.defaultAccountId,
    updated_at: new Date().toISOString(),
  }
}

function strategyFromRow(row: Record<string, unknown>): Strategy {
  return {
    id: String(row.id),
    name: String(row.name),
    status: row.status as Strategy['status'],
    summary: String(row.summary ?? ''),
    marketNote: String(row.market_note ?? ''),
    currentVersion: String(row.current_version ?? 'v1.0'),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    sortOrder: num(row.sort_order),
  }
}

function strategyToRow(strategy: Strategy): Record<string, unknown> {
  return {
    id: strategy.id,
    name: strategy.name,
    status: strategy.status,
    summary: strategy.summary,
    market_note: strategy.marketNote,
    current_version: strategy.currentVersion,
    created_at: strategy.createdAt,
    updated_at: strategy.updatedAt,
    sort_order: strategy.sortOrder,
  }
}

function versionFromRow(row: Record<string, unknown>): StrategyVersion {
  const rules = Array.isArray(row.rules) ? row.rules : []
  return {
    id: String(row.id),
    strategyId: String(row.strategy_id),
    versionLabel: String(row.version_label),
    changeNote: String(row.change_note ?? ''),
    rules: rules.map((rule) => {
      const item = rule as { title?: string; body?: string }
      return { title: String(item.title ?? ''), body: String(item.body ?? '') }
    }),
    createdAt: String(row.created_at),
  }
}

function versionToRow(version: StrategyVersion): Record<string, unknown> {
  return {
    id: version.id,
    strategy_id: version.strategyId,
    version_label: version.versionLabel,
    change_note: version.changeNote,
    rules: version.rules,
    created_at: version.createdAt,
  }
}

function noteFromRow(row: Record<string, unknown>): ResearchNote {
  return {
    id: String(row.id),
    strategyId: String(row.strategy_id),
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    createdAt: String(row.created_at),
  }
}

function noteToRow(note: ResearchNote): Record<string, unknown> {
  return {
    id: note.id,
    strategy_id: note.strategyId,
    title: note.title,
    body: note.body,
    created_at: note.createdAt,
  }
}

function tradeFromRow(row: Record<string, unknown>): Trade {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    strategyId: row.strategy_id ? String(row.strategy_id) : null,
    versionLabel: String(row.version_label ?? ''),
    symbol: String(row.symbol),
    venueLabel: String(row.venue_label ?? ''),
    direction: row.direction === 'short' ? 'short' : 'long',
    status: row.status === 'open' ? 'open' : 'closed',
    timeframe: String(row.timeframe ?? ''),
    entryAt: String(row.entry_at),
    exitAt: row.exit_at ? String(row.exit_at) : null,
    entryPrice: num(row.entry_price),
    exitPrice: row.exit_price == null || row.exit_price === '' ? null : num(row.exit_price),
    entryNotional: row.entry_notional == null || row.entry_notional === '' ? null : num(row.entry_notional),
    leverage: row.leverage == null || row.leverage === '' ? null : num(row.leverage),
    takeProfit: row.take_profit == null || row.take_profit === '' ? null : num(row.take_profit),
    takeProfitRule: String(row.take_profit_rule ?? ''),
    stopRule: String(row.stop_rule ?? ''),
    quantity: num(row.quantity),
    quantityUnit: String(row.quantity_unit ?? ''),
    quoteCurrency: String(row.quote_currency ?? 'USDT'),
    initialStop: num(row.initial_stop),
    fees: num(row.fees),
    slippage: num(row.slippage),
    execution: (row.execution as Trade['execution']) ?? 'as_planned',
    factNote: String(row.fact_note ?? ''),
    decisionNote: String(row.decision_note ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function tradeToRow(trade: Trade): Record<string, unknown> {
  return {
    id: trade.id,
    account_id: trade.accountId,
    strategy_id: trade.strategyId,
    version_label: trade.versionLabel,
    symbol: trade.symbol,
    venue_label: trade.venueLabel,
    direction: trade.direction,
    status: trade.status,
    timeframe: trade.timeframe,
    entry_at: trade.entryAt,
    exit_at: trade.exitAt,
    entry_price: trade.entryPrice,
    exit_price: trade.exitPrice,
    entry_notional: trade.entryNotional,
    leverage: trade.leverage,
    take_profit: trade.takeProfit,
    take_profit_rule: trade.takeProfitRule,
    stop_rule: trade.stopRule,
    quantity: trade.quantity,
    quantity_unit: trade.quantityUnit,
    quote_currency: trade.quoteCurrency,
    initial_stop: trade.initialStop,
    fees: trade.fees,
    slippage: trade.slippage,
    execution: trade.execution,
    fact_note: trade.factNote,
    decision_note: trade.decisionNote,
    created_at: trade.createdAt,
    updated_at: trade.updatedAt,
  }
}

function reviewFromRow(row: Record<string, unknown>): Review {
  return {
    id: String(row.id),
    tradeId: String(row.trade_id),
    facts: String(row.facts ?? ''),
    decision: String(row.decision ?? ''),
    lesson: String(row.lesson ?? ''),
    nextAction: String(row.next_action ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function reviewToRow(review: Review): Record<string, unknown> {
  return {
    id: review.id,
    trade_id: review.tradeId,
    facts: review.facts,
    decision: review.decision,
    lesson: review.lesson,
    next_action: review.nextAction,
    created_at: review.createdAt,
    updated_at: review.updatedAt,
  }
}

function attachmentFromRow(row: Record<string, unknown>): Attachment {
  const storagePath = String(row.storage_path)
  return {
    id: String(row.id),
    tradeId: row.trade_id ? String(row.trade_id) : null,
    strategyId: row.strategy_id ? String(row.strategy_id) : null,
    storagePath,
    fileName: String(row.file_name),
    mimeType: String(row.mime_type ?? ''),
    sizeBytes: num(row.size_bytes),
    createdAt: String(row.created_at),
    phase: attachmentPhase({
      storagePath,
      phase: row.phase === 'exit' || row.phase === 'entry' ? row.phase : null,
    }),
    sortOrder: num(row.sort_order),
  }
}

function attachmentToRow(attachment: Attachment, withPhase: boolean, withSort = attachmentSortColumn !== false): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id: attachment.id,
    trade_id: attachment.tradeId,
    strategy_id: attachment.strategyId,
    storage_path: attachment.storagePath,
    file_name: attachment.fileName,
    mime_type: attachment.mimeType,
    size_bytes: attachment.sizeBytes,
    created_at: attachment.createdAt,
  }
  if (withPhase) row.phase = attachmentPhase(attachment)
  if (withSort) row.sort_order = attachment.sortOrder ?? 0
  return row
}

/** Whether the live attachments table already has a phase column. */
let attachmentPhaseColumn: boolean | null = null
/** Whether the live attachments table already has a sort_order column. */
let attachmentSortColumn: boolean | null = null

/**
 * Inserts one attachment, omitting phase when the live table does not have that column yet.
 * @param supabase - Project client
 * @param attachment - File row to insert
 * @throws When the insert is rejected
 */
async function insertAttachment(supabase: SupabaseClient, attachment: Attachment): Promise<void> {
  const withPhase = attachmentPhaseColumn !== false
  const withSort = attachmentSortColumn !== false
  const { error } = await supabase.from('attachments').insert(attachmentToRow(attachment, withPhase, withSort))
  if (!error) {
    if (withPhase) attachmentPhaseColumn = true
    if (withSort) attachmentSortColumn = true
    return
  }
  if (withSort && missingSortColumn(error.message)) {
    attachmentSortColumn = false
    await insertAttachment(supabase, attachment)
    return
  }
  if (withPhase && missingPhaseColumn(error.message)) {
    attachmentPhaseColumn = false
    await insertAttachment(supabase, attachment)
    return
  }
  throw new Error(error.message)
}

/**
 * Inserts attachments, packing phase into the storage path when the column is absent.
 * @param supabase - Project client
 * @param attachments - Files to insert
 * @throws When the insert is rejected
 */
async function insertAttachmentRows(supabase: SupabaseClient, attachments: Attachment[]): Promise<void> {
  if (attachments.length === 0) return
  for (const attachment of attachments) await insertAttachment(supabase, attachment)
}

/** @param message - PostgREST error text */
function missingSortColumn(message: string): boolean {
  return message.includes('sort_order') && (message.includes('does not exist') || message.includes('Could not find') || message.includes('schema cache'))
}

function missingPhaseColumn(message: string): boolean {
  return message.includes('phase') && (message.includes('does not exist') || message.includes('Could not find') || message.includes('schema cache'))
}

function ruleFromRow(row: Record<string, unknown>): DisciplineRule {
  return {
    id: String(row.id),
    body: String(row.body),
    sortOrder: num(row.sort_order),
    active: Boolean(row.active),
  }
}

function insightFromRow(row: Record<string, unknown>): Insight {
  const packed = packedInsightItems(row.items)
  const items = Array.isArray(row.items)
    ? row.items.map((item) => String(item)).filter((item) => item.trim().length > 0)
    : packed.lines
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    kind: row.kind === 'text' ? 'text' : 'list',
    items,
    body: String(row.body ?? ''),
    importance: importanceFromRow(row.importance, packed.importance),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    sortOrder: num(row.sort_order),
  }
}

/**
 * Maps a reflection onto the insights row.
 * @param insight - Reflection to store
 * @param withColumn - When false, importance is kept inside items because the column is missing
 */
function insightToRow(insight: Insight, withColumn = insightImportanceColumn !== false): Record<string, unknown> {
  const importance = clampImportance(insight.importance)
  const row: Record<string, unknown> = {
    id: insight.id,
    name: insight.name,
    kind: insight.kind,
    items: withColumn ? insight.items : packedItems(insight, importance),
    body: insight.body,
    created_at: insight.createdAt,
    updated_at: insight.updatedAt,
    sort_order: insight.sortOrder,
  }
  if (withColumn) row.importance = importance
  return row
}

/**
 * Inserts reflections, packing importance into items when the column is absent.
 * @param supabase - Project client
 * @param insights - Reflections to insert
 * @throws When the insert is rejected
 */
async function insertInsightRows(supabase: SupabaseClient, insights: Insight[]): Promise<void> {
  if (insights.length === 0) return
  if (insightImportanceColumn !== false) {
    const { error } = await supabase.from('insights').insert(insights.map((insight) => insightToRow(insight, true)))
    if (!error) {
      insightImportanceColumn = true
      return
    }
    if (!missingImportanceColumn(error.message)) throw new Error(error.message)
    insightImportanceColumn = false
  }
  await insertRows(supabase, 'insights', insights.map((insight) => insightToRow(insight, false)))
}

/**
 * Reads importance and leftover lines from an items value written before the column existed.
 * @param value - The stored items field
 */
function packedInsightItems(value: unknown): { importance: number; lines: string[] } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { importance: 0, lines: [] }
  const packed = value as { importance?: unknown; lines?: unknown }
  const lines = Array.isArray(packed.lines)
    ? packed.lines.map((item) => String(item)).filter((item) => item.trim().length > 0)
    : []
  return { importance: clampImportance(packed.importance), lines }
}

/**
 * Stores importance beside any list lines that have not been rewritten as body text.
 * @param insight - Reflection being saved
 * @param importance - Clamped importance
 */
function packedItems(insight: Insight, importance: number): { importance: number; lines?: string[] } {
  if (insight.body.trim() || insight.items.length === 0) return { importance }
  return { importance, lines: insight.items }
}

/**
 * Prefers the importance column, and keeps a packed value if the new column is still the default 0.
 * @param column - Value from insights.importance, if the column exists
 * @param packed - Value stored in items before the column existed
 */
function importanceFromRow(column: unknown, packed: number): number {
  if (column == null) return packed
  const stored = clampImportance(column)
  return stored === 0 && packed > 0 ? packed : stored
}

/** @param message - PostgREST error text */
function missingImportanceColumn(message: string): boolean {
  return message.includes('importance') && (message.includes('does not exist') || message.includes('Could not find') || message.includes('schema cache'))
}

function ruleToRow(rule: DisciplineRule): Record<string, unknown> {
  return {
    id: rule.id,
    body: rule.body,
    sort_order: rule.sortOrder,
    active: rule.active,
  }
}
