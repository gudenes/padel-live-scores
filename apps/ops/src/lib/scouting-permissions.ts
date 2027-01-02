export type StaffUser = { id?: string; isOperator?: boolean; isScouter?: boolean; isViewer?: boolean }
export const canScout = (user: StaffUser | null | undefined) => !!(user?.isOperator || user?.isScouter)
export const canViewReports = (user: StaffUser | null | undefined) => canScout(user) || !!user?.isViewer
export const canWriteSession = (user: StaffUser, existing: { assigned_scouter_user_id?: string | null } | null) =>
  !!user.isOperator || (!!user.isScouter && !!user.id && (!existing || existing.assigned_scouter_user_id === user.id))

// Fail closed for scoped accounts, including unknown/new routes and server actions.
export function scouterRouteAllowed(path: string, method: string, viewer = false) {
  if (!viewer && (method === 'GET' || method === 'HEAD') && /^\/api\/internal\/scouting\/[0-9a-f-]{36}\/(?:live-bootstrap|broadcasts)$/i.test(path)) return true
  if ((method==='GET'||method==='HEAD'||(!viewer&&method==='POST')) && /^\/api\/internal\/scouting\/[0-9a-f-]{36}\/live-session$/i.test(path)) return true
  if ((method==='GET'||method==='HEAD') && /^\/api\/internal\/match-replay-alignment\/[0-9a-f-]{36}$/i.test(path)) return true
  if (path === '/api/internal/scouting-assistant' && method === 'POST') return true // Read-only search, including viewers.
  if ((method === 'GET' || method === 'HEAD') && /^\/api\/internal\/match-video\/[0-9a-f-]{36}(?:\/playback)?$/i.test(path)) return true
  if ((method==='GET'||method==='HEAD') && /^\/api\/internal\/lab-vision\/shot-map\/[0-9a-f-]{36}$/i.test(path)) return true
  if ((method==='GET'||method==='HEAD') && /^\/api\/internal\/lab-vision\/(results\/[0-9a-f-]{36}|assets\/[0-9a-f-]{36}\/(manifest|(?:movement-)?\d{3,4})\.json)$/i.test(path)) return true
  if ((method==='GET'||method==='HEAD') && /^\/lab-vision\/rally35\/(index\.html|app\.js|arena-v2\.glb|player-(navy|white)\.glb|camera-fit\.json|vendor\/(three\.module|OrbitControls|GLTFLoader|BufferGeometryUtils)\.js)$/.test(path)) return true
  if (['GET','HEAD','POST'].includes(method) && ['/api/internal/player-views','/api/internal/scouting-projects'].includes(path)) return true // Account-owned preferences only.
  const read = method === 'GET' || method === 'HEAD'
  if (['GET','HEAD','POST','DELETE'].includes(method) && /^\/api\/internal\/scouting-review-notes\/[0-9a-f-]{36}$/i.test(path)) return true
  if (method === 'POST' && path === '/api/internal/staff-profile') return true
  if (!viewer && method === 'POST' && path === '/api/internal/home-welcome') return true
  if(read && !viewer && (path==='/scouting/home'||path==='/scouting/home/examples'))return true
  if(read&&path==='/scouting/ultra')return true
  if(read&&['/scouting/shot-explorer','/scouting/shot-explorer/frame','/scouting/shot-explorer/reel','/scouting/projects','/scouting/players','/api/internal/scouting-intelligence','/api/internal/scouting-player-search'].includes(path))return true
  if(read && ['/scouting/academy','/training-media/milano.mp4'].includes(path)) return true
  if (read && /^\/flags\/[a-z]{2}\.png$/.test(path)) return true
  if (read && /^\/downloads\/padel-nachos-scout-\d+\.\d+\.\d+\.zip$/.test(path)) return true
  if (read && ['/scouting/court-empty.webp', '/scouting', '/scouting/matches', '/scouting/methodology', '/not-authorized'].includes(path)) return true
  if (read && /^\/scouting\/(manual\/)?[0-9a-f-]{36}\/report$/i.test(path)) return true
  if (read && /^\/api\/internal\/scouting\/[0-9a-f-]{36}(?:\/pregame)?$/i.test(path)) return true
  if (!viewer && read && (/^\/scouting\/[0-9a-f-]{36}\/live$/i.test(path) || /^\/api\/internal\/standalone-scouting\/[0-9a-f-]{36}$/i.test(path))) return true
  if (!viewer && read && /^\/scout-web\/[a-z0-9_./-]+\.(html|mjs|js|css|png|svg|webp)$/i.test(path)) return true
  if (viewer) return read && /^\/api\/internal\/(manual-)?video-scouting\/[0-9a-f-]{36}$/i.test(path)
  if (read && ['/api/internal/scouting-extension/session', '/api/internal/scouting-catalog','/api/internal/scouting-coaches', '/api/internal/tournament-explorer', '/api/internal/tournament-matches'].includes(path)) return true
  if (['GET','HEAD','POST'].includes(method) && /^\/api\/internal\/(manual-)?video-scouting\/[0-9a-f-]{36}$/i.test(path)) return true
  return ['GET','HEAD','POST'].includes(method) && path === '/api/internal/manual-scouting-matches'
}

export function staffLanding(user: StaffUser) {
  if (canScout(user)) return '/scouting/home'
  return user.isViewer ? '/scouting' : '/today'
}
