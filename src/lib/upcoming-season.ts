type EventDate = { starts_at: string; level: string | null }
const DAY = 86_400_000
export const PREVIEW_DAYS = 45

// Keep the normal live-week rail intact. During breaks show the next few
// events in date order, even when they fall beyond the calendar year.
export function carouselWindow<T extends EventDate>(rows: T[], now = Date.now()) {
  const week = rows.filter(t => Date.parse(t.starts_at) <= now + 7 * DAY)
  if (week.some(t => Date.parse(t.starts_at) > now)) return week
  const later = rows.filter(t => {
    const start = Date.parse(t.starts_at)
    return start > now + 7 * DAY && start <= now + PREVIEW_DAYS * DAY
  })
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  return [...week, ...later.slice(0, 4)]
}

export function calendarLink(event?: EventDate) {
  if (!event) return '/tournaments'
  const circuit = event.level?.startsWith('fip_') ? 'fip'
    : event.level?.startsWith('ppl') ? 'ppl'
    : ['major', 'finals', 'p1', 'p2'].includes(event.level ?? '') ? 'premier' : null
  return circuit ? `/tournaments?circuit=${circuit}&year=${event.starts_at.slice(0, 4)}` : '/tournaments'
}

// FIP sometimes republishes an event under its full name. Only prefer that
// row when the same tier, country, dates and edition number all match.
export function withoutFipAliases<T extends EventDate & { name: string; ends_at: string; country: string | null }>(rows: T[]) {
  const key = (t: T, name: string) => [t.level, t.country, t.starts_at, t.ends_at, name].join('|')
  const known = new Set(rows.map(t => key(t, t.name)))
  return rows.filter(t => {
    if (!t.level?.startsWith('fip_')) return true
    const full = t.name.replace('COM. VALENCIANA', 'COMUNIDAD VALENCIANA').replace('HOOFDDROP', 'HOOFDDORP')
    return full === t.name || !known.has(key(t, full))
  })
}
