const SHANGHAI = 'Asia/Shanghai'

/**
 * Interpret a datetime-local value as a wall clock in the given IANA zone
 * and return an ISO instant. China has no DST, so +08:00 is exact for Asia/Shanghai.
 */
export function wallToInstant(wall: string, timeZone = SHANGHAI): string {
  if (!wall) return ''
  const normalized = wall.length === 16 ? `${wall}:00` : wall
  if (timeZone === SHANGHAI) return new Date(`${normalized}+08:00`).toISOString()
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(normalized)
  if (!match) return new Date(normalized).toISOString()
  const [, year, month, day, hour, minute, second] = match
  const utcGuess = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second ?? 0)))
  const offset = zoneOffsetMs(utcGuess, timeZone)
  return new Date(utcGuess.getTime() - offset).toISOString()
}

/** Format an instant as `2026/12/08 14:32` in the trader's zone. */
export function formatStamp(iso: string | null, timeZone = SHANGHAI): string {
  if (!iso) return '—'
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const hour = pick('hour') === '24' ? '00' : pick('hour')
  return `${pick('year')}/${pick('month')}/${pick('day')} ${hour}:${pick('minute')}`
}

/** Value for `<input type="datetime-local">`. */
export function instantToWall(iso: string | null, timeZone = SHANGHAI): string {
  if (!iso) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const hour = pick('hour') === '24' ? '00' : pick('hour')
  return `${pick('year')}-${pick('month')}-${pick('day')}T${hour}:${pick('minute')}`
}

export function formatDay(timestamp: number, timeZone = SHANGHAI): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone,
    month: 'numeric',
    day: 'numeric',
  }).format(new Date(timestamp))
}

export interface PresetRange {
  id: '30d' | 'month' | 'year'
  label: string
  start: number
  end: number
}

/** Ranges are computed from a fixed "now" so the overview does not shift during a session render. */
export function presetRanges(now = new Date(), timeZone = SHANGHAI): PresetRange[] {
  const end = now.getTime()
  const wall = instantToWall(now.toISOString(), timeZone)
  const [date] = wall.split('T')
  const [year, month] = date.split('-').map(Number)
  return [
    { id: '30d', label: '近 30 天', start: end - 30 * 24 * 60 * 60 * 1000, end },
    { id: 'month', label: '本月', start: new Date(wallToInstant(`${year}-${String(month).padStart(2, '0')}-01T00:00`, timeZone)).getTime(), end },
    { id: 'year', label: '今年', start: new Date(wallToInstant(`${year}-01-01T00:00`, timeZone)).getTime(), end },
  ]
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant)
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  const hour = pick('hour') % 24
  const asUtc = Date.UTC(pick('year'), pick('month') - 1, pick('day'), hour, pick('minute'), pick('second'))
  return asUtc - instant.getTime()
}
