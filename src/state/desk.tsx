'use client'

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { buildSampleLedger } from '@/domain/sample'
import type { Account, DisciplineRule, Insight, Ledger, ResearchNote, Review, Settings, Strategy, StrategyVersion, Trade } from '@/domain/types'
import { applyAttachmentOrder, writeAttachmentOrder } from '@/data/attachment-order'
import { createApiStore, isEnvProject } from '@/data/api-store'
import {
  createCloudStore,
  createLocalStore,
  emptyLedger,
  readCloudConfig,
  writeCloudConfig,
  type CloudConfig,
  type LedgerStore,
} from '@/data/store'

interface DeskApi {
  ledger: Ledger
  ready: boolean
  source: 'local' | 'supabase'
  notice: string | null
  pending: boolean
  dismissNotice: () => void
  connect: (config: CloudConfig) => Promise<void>
  disconnect: () => Promise<void>
  loadSample: () => Promise<void>
  clearAll: () => Promise<void>
  saveSettings: (settings: Settings) => Promise<void>
  saveAccount: (account: Account) => Promise<void>
  deleteAccount: (id: string) => Promise<void>
  saveStrategy: (strategy: Strategy) => Promise<void>
  deleteStrategy: (id: string) => Promise<void>
  saveVersion: (version: StrategyVersion) => Promise<void>
  saveNote: (note: ResearchNote) => Promise<void>
  deleteNote: (id: string) => Promise<void>
  saveTrade: (trade: Trade, files?: TradeFileBatch, done?: string) => Promise<void>
  saveTrades: (trades: Trade[]) => Promise<void>
  deleteTrade: (id: string) => Promise<void>
  saveReview: (review: Review) => Promise<void>
  saveRule: (rule: DisciplineRule) => Promise<void>
  deleteRule: (id: string) => Promise<void>
  saveInsight: (insight: Insight) => Promise<void>
  deleteInsight: (id: string) => Promise<void>
  saveStrategyOrder: (ids: string[]) => Promise<void>
  saveInsightOrder: (ids: string[]) => Promise<void>
  renameAttachment: (id: string, fileName: string) => Promise<void>
  saveAttachmentOrder: (ids: string[]) => Promise<void>
  deleteAttachment: (id: string) => Promise<void>
  fileUrl: (id: string) => Promise<string | null>
}

/** Files chosen on the trade form, split by entry and exit. */
export interface TradeFileBatch {
  entry: File[]
  exit: File[]
}

const DeskContext = createContext<DeskApi | null>(null)

/**
 * Opens the env project through the Next routes, and any other project directly.
 * @param config - Url and key about to be used
 * @returns The store the desk should keep
 */
function openCloud(config: CloudConfig): LedgerStore {
  return isEnvProject(config) ? createApiStore() : createCloudStore(config)
}

/** The open ledger, whichever store is currently connected. */
export function useDesk(): DeskApi {
  const desk = useContext(DeskContext)
  if (!desk) throw new Error('工作台尚未准备好')
  return desk
}

/** Loads the ledger once and refreshes it after every write. */
export function DeskProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<LedgerStore>(createLocalStore())
  const [ledger, setLedger] = useState<Ledger>(emptyLedger())
  const [ready, setReady] = useState(false)
  const [source, setSource] = useState<'local' | 'supabase'>('local')
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const reload = async (store: LedgerStore) => {
    setLedger(withAttachmentOrder(await store.load()))
  }

  useEffect(() => {
    let cancel = false
    const config = readCloudConfig()
    const local = createLocalStore()
    if (!config) {
      storeRef.current = local
      void local.load().then((book) => {
        if (cancel) return
        setLedger(withAttachmentOrder(book))
        setSource('local')
        setNotice('账本目前在这台浏览器里。')
        setReady(true)
      })
      return () => {
        cancel = true
      }
    }
    const cloud = openCloud(config)
    void cloud.load().then((book) => {
      if (cancel) return
      storeRef.current = cloud
      setLedger(withAttachmentOrder(book))
      setSource('supabase')
      setNotice(null)
      setReady(true)
    }).catch((error: unknown) => {
      if (cancel) return
      storeRef.current = local
      const detail = error instanceof Error ? error.message : '连接失败'
      void local.load().then((book) => {
        if (cancel) return
        setLedger(withAttachmentOrder(book))
        setSource('local')
        setNotice(`Supabase 暂时连不上（${detail}）。这台浏览器上的账本仍可使用。`)
        setReady(true)
      })
    })
    return () => {
      cancel = true
    }
  }, [])

  const api = useMemo<DeskApi>(() => {
    const run = async (task: () => Promise<void>, success?: string) => {
      setPending(true)
      try {
        await task()
        await reload(storeRef.current)
        if (success) toast.success(success)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '没有保存成功')
        throw error
      } finally {
        setPending(false)
      }
    }
    return {
      ledger,
      ready,
      source,
      notice,
      pending,
      dismissNotice: () => setNotice(null),
      connect: async (config) => {
        const cloud = openCloud(config)
        const book = await cloud.load()
        writeCloudConfig(config)
        storeRef.current = cloud
        setLedger(withAttachmentOrder(book))
        setSource('supabase')
        setNotice(null)
        toast.success('已连上 Supabase')
      },
      disconnect: async () => {
        writeCloudConfig(null)
        const local = createLocalStore()
        storeRef.current = local
        setLedger(withAttachmentOrder(await local.load()))
        setSource('local')
        setNotice('已改回这台浏览器上的账本。')
      },
      loadSample: () => run(async () => {
        await storeRef.current.replaceAll(buildSampleLedger())
      }, '已载入示例账本。这些数字是演示，不是你的成交。'),
      clearAll: () => run(async () => {
        await storeRef.current.replaceAll(emptyLedger())
      }, '账本已清空'),
      saveSettings: (settings) => run(() => storeRef.current.saveSettings(settings), '已保存设置'),
      saveAccount: (account) => run(() => storeRef.current.saveAccount(account), '已保存账户'),
      deleteAccount: (id) => run(() => storeRef.current.deleteAccount(id), '已删除账户'),
      saveStrategy: (strategy) => run(() => storeRef.current.saveStrategy(strategy), '已保存策略'),
      deleteStrategy: (id) => run(() => storeRef.current.deleteStrategy(id), '已删除策略'),
      saveVersion: (version) => run(() => storeRef.current.saveVersion(version)),
      saveNote: (note) => run(() => storeRef.current.saveNote(note), '已记下'),
      deleteNote: (id) => run(() => storeRef.current.deleteNote(id)),
      saveTrade: (trade, files, done = '交易已记入') => run(async () => {
        await storeRef.current.saveTrade(trade)
        if (files?.entry.length) await storeRef.current.addFiles(files.entry, { tradeId: trade.id, phase: 'entry' })
        if (files?.exit.length) await storeRef.current.addFiles(files.exit, { tradeId: trade.id, phase: 'exit' })
      }, done),
      saveTrades: (trades) => run(async () => {
        for (const trade of trades) await storeRef.current.saveTrade(trade)
      }, `已导入 ${trades.length} 笔`),
      deleteTrade: (id) => run(() => storeRef.current.deleteTrade(id), '已删除这笔交易'),
      saveReview: (review) => run(() => storeRef.current.saveReview(review), '复盘已保存'),
      saveRule: (rule) => run(() => storeRef.current.saveRule(rule), '已保存纪律'),
      deleteRule: (id) => run(() => storeRef.current.deleteRule(id)),
      saveInsight: (insight) => run(() => storeRef.current.saveInsight(insight), '已保存'),
      deleteInsight: (id) => run(() => storeRef.current.deleteInsight(id), '已删除'),
      saveStrategyOrder: (ids) => run(() => storeRef.current.saveStrategyOrder(ids)),
      saveInsightOrder: (ids) => run(() => storeRef.current.saveInsightOrder(ids)),
      renameAttachment: (id, fileName) => run(() => storeRef.current.renameAttachment(id, fileName)),
      saveAttachmentOrder: (ids) => run(async () => {
        writeAttachmentOrder(ids)
        await storeRef.current.saveAttachmentOrder(ids)
      }),
      deleteAttachment: (id) => run(async () => {
        const file = storeRef.current && ledger.attachments.find((item) => item.id === id)
        if (!file) return
        await storeRef.current.deleteAttachment(file)
      }, '已移除文件'),
      fileUrl: async (id) => {
        const file = ledger.attachments.find((item) => item.id === id)
        if (!file) return null
        return storeRef.current.fileUrl(file)
      },
    }
  }, [ledger, notice, pending, ready, source])

  return <DeskContext.Provider value={api}>{children}</DeskContext.Provider>
}

/**
 * Fills attachment order kept in this browser when the live table has no sort column yet.
 * @param ledger - Book just loaded from the store
 * @returns The same book with attachment sortOrder applied
 */
function withAttachmentOrder(ledger: Ledger): Ledger {
  return { ...ledger, attachments: applyAttachmentOrder(ledger.attachments) }
}
