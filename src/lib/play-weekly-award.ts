import { leaderboardWeek } from './leaderboard-week'

export type AwardText = { en: string; es?: string; pt?: string; fr?: string; it?: string }
export interface ConfirmedWeeklyAward {
  id: string
  status: 'confirmed'
  /** Monday's calendar date in Europe/Madrid. */
  weekStart: string
  winnerUserId: string
  prize: AwardText
  winningReason: AwardText
  firstChampion: boolean
  /** Explicit extension, including the final settlement, in an ISO timestamp. */
  closedAt?: string
  /** Local visual validation; no claim that the prize has been confirmed. */
  animationPreview?: boolean
  artwork?: string
  nextEvent?: AwardText
}
export interface WeeklyAwardView extends ConfirmedWeeklyAward {
  winnerName: string
  weekEnd: string
  weekOffset: number
  isWinner: boolean
}
export interface WeeklyAwardResponse { award: WeeklyAwardView | null; viewerKey: string }

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function awardText(value: unknown): AwardText | null {
  if (!value || typeof value !== 'object') return null
  const text = value as Record<string, unknown>
  if (typeof text.en !== 'string' || !text.en.trim()) return null
  const result: AwardText = { en: text.en.trim() }
  for (const locale of ['es', 'pt', 'fr', 'it'] as const) {
    if (typeof text[locale] === 'string' && text[locale].trim()) result[locale] = text[locale].trim()
  }
  return result
}

/** Fail closed: incomplete/draft awards and non-Monday dates are not announcements. */
export function parseConfirmedAward(value: unknown): ConfirmedWeeklyAward | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (row.status !== 'confirmed' || typeof row.id !== 'string' || !row.id.trim()) return null
  if (typeof row.winnerUserId !== 'string' || !uuid.test(row.winnerUserId)) return null
  if (typeof row.weekStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.weekStart)) return null
  const monday = new Date(`${row.weekStart}T12:00:00Z`)
  if (!Number.isFinite(monday.getTime()) || monday.getUTCDay() !== 1 || monday.toISOString().slice(0, 10) !== row.weekStart) return null
  const prize = awardText(row.prize), winningReason = awardText(row.winningReason)
  if (!prize || !winningReason) return null
  const nextEvent = row.nextEvent === undefined ? undefined : awardText(row.nextEvent)
  if (nextEvent === null) return null
  const artwork = typeof row.artwork === 'string' && /^\/play\/celebrations\/[a-zA-Z0-9_-]+\.png$/.test(row.artwork) ? row.artwork : undefined
  let closedAt: string | undefined
  if (row.closedAt !== undefined) {
    if (typeof row.closedAt !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(row.closedAt)) return null
    const instant = new Date(row.closedAt)
    if (!Number.isFinite(instant.getTime()) || instant < new Date(leaderboardWeek(0, monday).end)) return null
    closedAt = instant.toISOString()
  }
  return { id: row.id.trim(), status: 'confirmed', weekStart: row.weekStart, winnerUserId: row.winnerUserId, prize, winningReason, firstChampion: row.firstChampion === true,
    ...(closedAt ? { closedAt } : {}), ...(row.animationPreview === true ? { animationPreview: true } : {}),
    ...(artwork ? { artwork } : {}), ...(nextEvent ? { nextEvent } : {}) }
}

function awardEndDate(award: ConfirmedWeeklyAward) {
  return award.closedAt
    ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(award.closedAt))
    : leaderboardWeek(0, new Date(`${award.weekStart}T12:00:00Z`)).labelEnd.slice(0, 10)
}

/** The current-week tab carries the latest completed award; history is exact-week only. */
export function selectWeeklyAward(values: unknown, offset: number, now = new Date()) {
  if (!Array.isArray(values)) return null
  const current = leaderboardWeek(0, now)
  const selected = leaderboardWeek(offset, now).labelStart.slice(0, 10)
  const candidates = values.map(parseConfirmedAward).filter((value): value is ConfirmedWeeklyAward => value !== null)
    .filter(award => {
      const end = award.closedAt ?? leaderboardWeek(0, new Date(`${award.weekStart}T12:00:00Z`)).end
      return new Date(end) <= now && (offset === 0 || award.weekStart === selected)
    }).sort((a, b) => b.weekStart.localeCompare(a.weekStart))
  const award = candidates[0]
  if (!award) return null
  // Conflicting confirmations require operator correction, not an arbitrary winner.
  if (candidates.filter(candidate => candidate.weekStart === award.weekStart).length !== 1) return null
  const week = leaderboardWeek(0, new Date(`${award.weekStart}T12:00:00Z`))
  const weekOffset = Math.round((Date.parse(current.labelStart) - Date.parse(week.labelStart)) / (7 * 86400000))
  return { ...award, weekEnd: awardEndDate(award), weekOffset }
}

export function localizedAwardText(text: AwardText, locale: string) {
  return text[locale as keyof AwardText] || text.en
}

export function parseWeeklyAwardResponse(value: unknown): WeeklyAwardResponse {
  const empty = { award: null, viewerKey: '' }
  if (!value || typeof value !== 'object') return empty
  const response = value as Record<string, unknown>
  if (typeof response.viewerKey !== 'string') return empty
  const base = parseConfirmedAward(response.award)
  if (!base) return { award: null, viewerKey: response.viewerKey }
  const raw = response.award as Record<string, unknown>
  if (typeof raw.winnerName !== 'string' || !raw.winnerName.trim() || typeof raw.weekEnd !== 'string' ||
    typeof raw.weekOffset !== 'number' || !Number.isInteger(raw.weekOffset) || raw.weekOffset < 1 || raw.weekOffset > 520) return empty
  const expectedEnd = awardEndDate(base)
  if (raw.weekEnd !== expectedEnd) return empty
  return { viewerKey: response.viewerKey, award: { ...base, winnerName: raw.winnerName, weekEnd: raw.weekEnd, weekOffset: raw.weekOffset, isWinner: raw.isWinner === true } }
}
