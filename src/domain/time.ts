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

/**
 * Overview windows in the trader's zone.
 * Each window runs through the end of its period, so a close dated later today or tomorrow
 * is not dropped just because the clock has not reached that minute yet.
 * @param now - The instant the page opened.
 * @param timeZone - IANA zone, default Asia/Shanghai.
 * @returns The last 30 days through tomorrow, this month, and this year.
 */
export function presetRanges(now = new Date(), timeZone = SHANGHAI): PresetRange[] {
  const wall = instantToWall(now.toISOString(), timeZone)
  const [date] = wall.split('T')
  const [year, month, day] = date.split('-').map(Number)
  const tomorrow = shiftWallDate(year, month, day, 1)
  const endSoon = endOfWallDay(tomorrow.year, tomorrow.month, tomorrow.day, timeZone)
  return [
    { id: '30d', label: '近 30 天', start: endSoon - 30 * 24 * 60 * 60 * 1000, end: endSoon },
    { id: 'month', label: '本月', start: startOfWallDay(year, month, 1, timeZone), end: endOfWallMonth(year, month, timeZone) },
    { id: 'year', label: '今年', start: startOfWallDay(year, 1, 1, timeZone), end: endOfWallMonth(year, 12, timeZone) },
  ]
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function shiftWallDate(year: number, month: number, day: number, days: number) {
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() }
}

function startOfWallDay(year: number, month: number, day: number, timeZone: string): number {
  return new Date(wallToInstant(`${year}-${pad(month)}-${pad(day)}T00:00`, timeZone)).getTime()
}

/** Last millisecond of a wall-clock day. */
function endOfWallDay(year: number, month: number, day: number, timeZone: string): number {
  const next = shiftWallDate(year, month, day, 1)
  return startOfWallDay(next.year, next.month, next.day, timeZone) - 1
}

function endOfWallMonth(year: number, month: number, timeZone: string): number {
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }
  return startOfWallDay(next.year, next.month, 1, timeZone) - 1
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
