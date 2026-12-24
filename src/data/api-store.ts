import type { LedgerStore } from '@/data/contracts'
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

/**
 * Ledger store that calls the Next.js routes. The server reads Supabase from `.env`.
 * @returns A store with the same surface as the browser Supabase client
 */
export function createApiStore(): LedgerStore {
  return {
    kind: 'supabase',
    load: () => request<Ledger>('/api/ledger'),
    saveSettings: (settings) => send('/api/settings', 'PUT', settings),
    saveAccount: (account) => send('/api/records/accounts', 'POST', account),
    deleteAccount: (id) => send(`/api/records/accounts/${id}`, 'DELETE'),
    saveStrategy: (strategy) => send('/api/records/strategies', 'POST', strategy),
    deleteStrategy: (id) => send(`/api/records/strategies/${id}`, 'DELETE'),
    saveVersion: (version) => send('/api/records/versions', 'POST', version),
    saveNote: (note) => send('/api/records/notes', 'POST', note),
    deleteNote: (id) => send(`/api/records/notes/${id}`, 'DELETE'),
    saveTrade: (trade) => send('/api/records/trades', 'POST', trade),
    deleteTrade: (id) => send(`/api/records/trades/${id}`, 'DELETE'),
    saveReview: (review) => send('/api/records/reviews', 'POST', review),
    saveRule: (rule) => send('/api/records/rules', 'POST', rule),
    deleteRule: (id) => send(`/api/records/rules/${id}`, 'DELETE'),
    saveInsight: (insight) => send('/api/records/insights', 'POST', insight),
    deleteInsight: (id) => send(`/api/records/insights/${id}`, 'DELETE'),
    saveStrategyOrder: (ids) => send('/api/order', 'PUT', { kind: 'strategies', ids }),
    saveInsightOrder: (ids) => send('/api/order', 'PUT', { kind: 'insights', ids }),
    addFiles: async (files, link) => {
      const form = new FormData()
      for (const file of files) form.append('files', file)
      if (link.tradeId) form.append('tradeId', link.tradeId)
      if (link.strategyId) form.append('strategyId', link.strategyId)
      return request<Attachment[]>('/api/attachments', { method: 'POST', body: form })
    },
    deleteAttachment: (attachment) => send(`/api/attachments/${attachment.id}`, 'DELETE'),
    fileUrl: async (attachment) => {
      const body = await request<{ url: string | null }>(`/api/attachments/${attachment.id}`)
      return body.url
    },
    replaceAll: (ledger) => send('/api/ledger', 'PUT', ledger),
  }
}

/**
 * True when this config is the project already stored in `.env`, so the API should own it.
 * @param config - Url and key the desk is about to open
 * @returns Whether the Next routes can serve this project
 */
export function isEnvProject(config: { url: string; key: string }): boolean {
  return config.url === process.env.NEXT_PUBLIC_SUPABASE_URL && config.key === process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
}

async function send(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: Account | Settings | Strategy | StrategyVersion | ResearchNote | Trade | Review | DisciplineRule | Insight | Ledger | { kind: 'strategies' | 'insights'; ids: string[] }): Promise<void> {
  await request(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
  })
}

/**
 * Fetches one route and throws the server error message when the status is not ok.
 * @param path - App route
 * @param init - Fetch options. JSON routes set their own content type
 * @returns The parsed JSON body, or undefined for 204
 * @throws When the response is not ok
 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (response.status === 204) return undefined as T
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
      ? payload.error
      : '请求失败'
    throw new Error(message)
  }
  return payload as T
}
