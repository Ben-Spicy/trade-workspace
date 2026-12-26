import { normalizeInsight } from '@/domain/insight'
import { attachmentPhase, compareAttachments, type Attachment, type Ledger } from '@/domain/types'
import { EMPTY_SETTINGS } from '@/domain/types'
import type { CloudConfig, LedgerStore } from '@/data/contracts'

export type { CloudConfig, FileLink, LedgerStore } from '@/data/contracts'
export { createCloudStore } from '@/data/cloud'

const LEDGER_KEY = 'trade-desk-ledger-v1'
const CONFIG_KEY = 'trade-desk-supabase'
const LOCAL_FLAG = 'trade-desk-prefer-local'

function preferLocal(): boolean {
  return typeof window !== 'undefined' && sessionStorage.getItem(LOCAL_FLAG) === '1'
}

/** Reads the Next.js env first, so the project in `.env` is the ledger that opens. */
export function readCloudConfig(): CloudConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (url && key && !preferLocal()) return { url, key }
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(CONFIG_KEY)
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as CloudConfig
        if (parsed.url && parsed.key) return parsed
      } catch {
        localStorage.removeItem(CONFIG_KEY)
      }
    }
  }
  return null
}

/** Remembers a manual project, or marks this tab as staying on the browser ledger. */
export function writeCloudConfig(config: CloudConfig | null): void {
  if (typeof window === 'undefined') return
  if (!config) {
    localStorage.removeItem(CONFIG_KEY)
    sessionStorage.setItem(LOCAL_FLAG, '1')
    return
  }
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
  sessionStorage.removeItem(LOCAL_FLAG)
}

/** Empty book, including the default risk cap. */
export function emptyLedger(): Ledger {
  return {
    accounts: [],
    settings: { ...EMPTY_SETTINGS },
    strategies: [],
    versions: [],
    notes: [],
    trades: [],
    reviews: [],
    attachments: [],
    rules: [],
    insights: [],
  }
}

/** Browser ledger. Files live in IndexedDB so screenshots are not stuffed into localStorage. */
export function createLocalStore(): LedgerStore {
  return {
    kind: 'local',
    load: async () => readLocal(),
    saveSettings: async (settings) => updateLocal((ledger) => ({ ...ledger, settings })),
    saveAccount: async (account) => updateLocal((ledger) => ({ ...ledger, accounts: upsert(ledger.accounts, account) })),
    deleteAccount: async (id) => updateLocal((ledger) => ({
      ...ledger,
      accounts: ledger.accounts.filter((account) => account.id !== id),
      settings: { ...ledger.settings, defaultAccountId: ledger.settings.defaultAccountId === id ? null : ledger.settings.defaultAccountId },
    })),
    saveStrategy: async (strategy) => updateLocal((ledger) => ({ ...ledger, strategies: upsert(ledger.strategies, strategy) })),
    deleteStrategy: async (id) => updateLocal((ledger) => ({
      ...ledger,
      strategies: ledger.strategies.filter((strategy) => strategy.id !== id),
      versions: ledger.versions.filter((version) => version.strategyId !== id),
      notes: ledger.notes.filter((note) => note.strategyId !== id),
      trades: ledger.trades.map((trade) => (trade.strategyId === id ? { ...trade, strategyId: null } : trade)),
      attachments: ledger.attachments.filter((file) => file.strategyId !== id),
    })),
    saveVersion: async (version) => updateLocal((ledger) => ({ ...ledger, versions: upsert(ledger.versions, version) })),
    saveNote: async (note) => updateLocal((ledger) => ({ ...ledger, notes: upsert(ledger.notes, note) })),
    deleteNote: async (id) => updateLocal((ledger) => ({ ...ledger, notes: ledger.notes.filter((note) => note.id !== id) })),
    saveTrade: async (trade) => updateLocal((ledger) => ({ ...ledger, trades: upsert(ledger.trades, trade) })),
    deleteTrade: async (id) => {
      const current = readLocal()
      const gone = current.attachments.filter((file) => file.tradeId === id)
      await Promise.all(gone.map((file) => removeBlob(file.storagePath)))
      updateLocal((ledger) => ({
        ...ledger,
        trades: ledger.trades.filter((trade) => trade.id !== id),
        reviews: ledger.reviews.filter((review) => review.tradeId !== id),
        attachments: ledger.attachments.filter((file) => file.tradeId !== id),
      }))
    },
    saveReview: async (review) => updateLocal((ledger) => ({ ...ledger, reviews: upsert(ledger.reviews, review) })),
    saveRule: async (rule) => updateLocal((ledger) => ({ ...ledger, rules: upsert(ledger.rules, rule) })),
    deleteRule: async (id) => updateLocal((ledger) => ({ ...ledger, rules: ledger.rules.filter((rule) => rule.id !== id) })),
    saveInsight: async (insight) => updateLocal((ledger) => ({ ...ledger, insights: upsert(ledger.insights, insight) })),
    deleteInsight: async (id) => updateLocal((ledger) => ({ ...ledger, insights: ledger.insights.filter((insight) => insight.id !== id) })),
    saveStrategyOrder: async (ids) => updateLocal((ledger) => ({
      ...ledger,
      strategies: ledger.strategies.map((strategy) => {
        const index = ids.indexOf(strategy.id)
        return index === -1 ? strategy : { ...strategy, sortOrder: index }
      }),
    })),
    saveInsightOrder: async (ids) => updateLocal((ledger) => ({
      ...ledger,
      insights: ledger.insights.map((insight) => {
        const index = ids.indexOf(insight.id)
        return index === -1 ? insight : { ...insight, sortOrder: index }
      }),
    })),
    addFiles: async (files, link) => {
      const created: Attachment[] = []
      const phase = link.phase === 'exit' ? 'exit' : 'entry'
      const current = readLocal().attachments.filter((file) => {
        const sameTrade = (link.tradeId ?? null) === file.tradeId
        const sameStrategy = (link.strategyId ?? null) === file.strategyId
        return sameTrade && sameStrategy && attachmentPhase(file) === phase
      })
      let nextOrder = current.length === 0 ? 0 : Math.max(...current.map((file) => file.sortOrder ?? 0), current.length - 1) + 1
      for (const file of files) {
        const attachment: Attachment = {
          id: crypto.randomUUID(),
          tradeId: link.tradeId ?? null,
          strategyId: link.strategyId ?? null,
          storagePath: crypto.randomUUID(),
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          createdAt: new Date().toISOString(),
          phase,
          sortOrder: nextOrder,
        }
        nextOrder += 1
        await putBlob(attachment.storagePath, file)
        created.push(attachment)
      }
      updateLocal((ledger) => ({ ...ledger, attachments: [...ledger.attachments, ...created] }))
      return created
    },
    renameAttachment: async (id, fileName) => {
      const next = fileName.trim()
      if (!next) throw new Error('文件名不能为空')
      updateLocal((ledger) => ({
        ...ledger,
        attachments: ledger.attachments.map((file) => (file.id === id ? { ...file, fileName: next } : file)),
      }))
    },
    saveAttachmentOrder: async (ids) => updateLocal((ledger) => ({
      ...ledger,
      attachments: ledger.attachments.map((file) => {
        const index = ids.indexOf(file.id)
        return index === -1 ? file : { ...file, sortOrder: index }
      }),
    })),
    deleteAttachment: async (attachment) => {
      await removeBlob(attachment.storagePath)
      updateLocal((ledger) => ({ ...ledger, attachments: ledger.attachments.filter((file) => file.id !== attachment.id) }))
    },
    fileUrl: async (attachment) => {
      const blob = await getBlob(attachment.storagePath)
      return blob ? URL.createObjectURL(blob) : null
    },
    replaceAll: async (ledger) => {
      localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger))
    },
  }
}
function readLocal(): Ledger {
  const raw = localStorage.getItem(LEDGER_KEY)
  if (!raw) return emptyLedger()
  try {
    const parsed = JSON.parse(raw) as Ledger
    return {
      ...emptyLedger(),
      ...parsed,
      settings: { ...EMPTY_SETTINGS, ...parsed.settings },
      insights: (parsed.insights ?? []).map(normalizeInsight),
      attachments: (parsed.attachments ?? []).map((file) => ({ ...file, phase: attachmentPhase(file), sortOrder: file.sortOrder ?? 0 })).sort(compareAttachments),
    }
  } catch {
    return emptyLedger()
  }
}

function updateLocal(change: (ledger: Ledger) => Ledger): void {
  const next = change(readLocal())
  localStorage.setItem(LEDGER_KEY, JSON.stringify(next))
}

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  const index = items.findIndex((current) => current.id === item.id)
  if (index === -1) return [...items, item]
  const next = items.slice()
  next[index] = item
  return next
}

function openFiles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('trade-desk-files', 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('files')) request.result.createObjectStore('files')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开本地文件库'))
  })
}

async function putBlob(key: string, blob: Blob): Promise<void> {
  const db = await openFiles()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').put(blob, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

async function getBlob(key: string): Promise<Blob | null> {
  const db = await openFiles()
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction('files', 'readonly')
    const request = tx.objectStore('files').get(key)
    request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null)
    request.onerror = () => reject(request.error)
  })
  db.close()
  return blob
}

async function removeBlob(key: string): Promise<void> {
  const db = await openFiles()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}
