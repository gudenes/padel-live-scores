import { isAdminOrigin } from '../admin-origins'
import type { AdminAnalyticsConfig } from './admin-config'

// A literal screen catalog keeps URLs, record IDs, free text and filters out of PostHog.
const adminAreas = new Set([
  'ads',
  'announcements',
  'brands',
  'entry-lists',
  'growth',
  'highlights',
  'managed-events',
  'mcp-access',
  'needs-review',
  'news',
  'news-sources',
  'odds',
  'office',
  'partners',
  'play',
  'player-claims',
  'player-suggestions',
  'players',
  'shot-library',
  'simulator',
  'streams',
  'system',
  'team-access',
  'team-image',
  'teams',
  'today',
  'tournament-explorer',
  'world-cup-history',
  'yt-channels',
  'lab-vision',
])
const scoutingAreas = new Set(['home', 'shot-explorer', 'ultra', 'academy', 'methodology', 'matches'])
type Params = Pick<URLSearchParams, 'get'>
export function screenName(path: string, params: Params) {
  const [area, child, sub, tail] = path.split('/').slice(1)
  if (adminAreas.has(area)) return 'ops_' + area.replaceAll('-', '_')
  if (area !== 'scouting') return null
  if (!child) return 'matches'
  if (child === 'players') {
    if (sub === 'birthplace-preview') return 'birthplace_preview'
    const player = params.get('player')
    if (player) return player.includes('~') ? 'pair_profile' : 'player_profile'
    return params.get('view') === 'pairs' ? 'pair_directory' : 'player_directory'
  }
  if (child === 'projects') return params.get('project') ? 'project_detail' : 'projects'
  if (scoutingAreas.has(child)) return child.replaceAll('-', '_')
  if (child === 'manual' && tail === 'report') return 'manual_report'
  if (sub === 'report') return 'match_report'
  if (sub === 'live') return 'live_scouting'
  return 'scouting_workspace'
}

export const features = {
  report: [
    'Overview',
    'Players',
    'Movement load',
    'Video review',
    'Point review',
    'Pre-game',
    'statistics',
    'shots',
    'direction',
    'serve',
    'smashes',
    'pace',
    'tracking',
    'movement',
  ],
  profile: ['overview', 'serve-direction', 'court-movement', 'shot-selection'],
  matches: ['filters_opened', 'filters_applied'],
  export: ['csv', 'json'],
  library: [
    'Overview',
    'Assists',
    'Attack',
    'Smashes',
    'Defense',
    'Shot detail',
    'Movement',
    'Clutch impact',
    'Results',
    'Pressure',
    'Rallies',
    'Court position',
    'Coverage',
  ],
  home: [
    'library_opened',
    'project_summary',
    'data_quality',
    'player_directory',
    'update_opened',
    'point_opened',
    'match_opened',
    'rally_expanded',
  ],
} as const
export type Feature = keyof typeof features
export type Usage = (feature: Feature, action: string) => void
const choiceKey = (id: string) => 'pl_admin_usage_v1:' + id
const change = 'pl-admin-analytics-changed'
export function permission(id: string): boolean | null {
  try {
    if (localStorage.getItem('pn_analytics_opt_out') === '1') return false
    const c = JSON.parse(localStorage.getItem(choiceKey(id)) || 'null')
    const age = Date.now() - c?.at
    if (typeof c?.allow === 'boolean' && age >= 0 && age < 365 * 86400000) return c.allow
    return null
  } catch {
    return false
  }
}
export function choose(id: string, allow: boolean) {
  try {
    if (allow && localStorage.getItem('pn_analytics_opt_out') === '1') return false
    localStorage.setItem(choiceKey(id), JSON.stringify({ allow, at: Date.now() }))
    window.dispatchEvent(new Event(change))
  } catch {
    return false
  }
  return permission(id) === allow
}
export function subscribe(changeHandler: () => void) {
  window.addEventListener(change, changeHandler)
  window.addEventListener('storage', changeHandler)
  window.addEventListener('focus', changeHandler)
  return () => {
    window.removeEventListener(change, changeHandler)
    window.removeEventListener('storage', changeHandler)
    window.removeEventListener('focus', changeHandler)
  }
}

export function capture(config: AdminAnalyticsConfig, feature?: Feature, action?: string) {
  const screen = screenName(location.pathname, new URLSearchParams(location.search))
  if (!screen || permission(config.distinctId) !== true) return
  if (
    feature &&
    (!Object.hasOwn(features, feature) || !(features[feature] as readonly string[]).includes(action ?? ''))
  )
    return
  const properties = {
    app_surface: 'admin',
    $host: isAdminOrigin(location.origin) ? location.hostname : 'other',
    environment: 'production',
    role: config.role,
    screen,
    ...(feature ? { feature, action } : {}),
    $process_person_profile: false,
    $geoip_disable: true,
  }
  try {
    void fetch('https://eu.i.posthog.com/i/v0/e/', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: config.token,
        distinct_id: config.distinctId,
        event: feature ? 'admin_feature_used' : 'admin_page_viewed',
        properties,
      }),
    }).catch(() => {})
  } catch {
    /* Usage reporting must never block the app. */
  }
}
