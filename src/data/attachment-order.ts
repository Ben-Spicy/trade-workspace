const ORDER_KEY = 'trade-desk-attachment-order'

/**
 * Reads file order kept in this browser while the live table has no sort_order column.
 * @returns Attachment id to sort index, or an empty map
 */
export function readAttachmentOrder(): Record<string, number> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(ORDER_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const order: Record<string, number> = {}
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) order[id] = value
    }
    return order
  } catch {
    return {}
  }
}

/**
 * Remembers one list of attachment ids in display order.
 * @param ids - File ids in the order the user arranged
 */
export function writeAttachmentOrder(ids: string[]): void {
  if (typeof window === 'undefined') return
  const order = readAttachmentOrder()
  ids.forEach((id, index) => {
    order[id] = index
  })
  localStorage.setItem(ORDER_KEY, JSON.stringify(order))
}

/**
 * Applies browser-kept order onto files whose stored sort is still the default.
 * @param files - Attachments from the ledger
 * @returns The same files with sortOrder filled from this browser when needed
 */
export function applyAttachmentOrder<T extends { id: string; sortOrder: number }>(files: T[]): T[] {
  const order = readAttachmentOrder()
  if (Object.keys(order).length === 0) return files
  return files.map((file) => (order[file.id] == null ? file : { ...file, sortOrder: order[file.id] }))
}
