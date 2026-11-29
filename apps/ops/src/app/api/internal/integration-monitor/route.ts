import { loadIntegrationHistory } from '@/lib/integration-history-source'
import { liveRaceHealth } from '@/lib/live-race-health'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { serviceClient } from '@/lib/supabase'
import { feedHealth, feedsFromHistory, monitorSnapshot, type IntegrationMonitor } from '@/lib/integration-monitor'

export const dynamic = 'force-dynamic'
export const maxDuration = 20
let cached: { at: number; data: IntegrationMonitor } | null = null
let pending: Promise<IntegrationMonitor> | null = null

async function load(): Promise<IntegrationMonitor> {
  const now = Date.now()
  const health = async () => {
    // Server-owned URL, never a caller-provided proxy target. /health requires no credential.
    const base = process.env.PADELGOD_HEALTH_URL ?? 'https://padel-live-scores-production-4189.up.railway.app/health'
    const response = await fetch(base, { cache: 'no-store', signal: AbortSignal.timeout(6000), redirect: 'error' })
    if (!response.ok) throw new Error('Worker unavailable')
    return response.json()
  }
  const feeds = async () => {
    try { return feedsFromHistory(await loadIntegrationHistory(24), now) }
    catch { return [feedHealth('fip', 'FIP ingestion', null, null, null, false, now),
      feedHealth('crionet', 'Crionet ingestion', null, null, null, false, now)] }
  }
  const race = async () => {
    try { const result=await serviceClient().rpc('live_race_health').abortSignal(AbortSignal.timeout(8000));return result.error?null:result.data } catch {return null}
  }
  const [worker, history, live] = await Promise.allSettled([health(), feeds(), race()])
  return {...monitorSnapshot(worker.status === 'fulfilled' ? worker.value : null, history.status === 'fulfilled' ? history.value : [], Date.now()),liveRace:liveRaceHealth(live.status==='fulfilled'?live.value:null)}
}
export async function GET() {
  const session = await auth()
  if (!session?.user?.isOperator) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!cached || Date.now() - cached.at >= 30_000) {
    pending ??= load().then(data => { cached = { at: Date.now(), data }; return data }).finally(() => { pending = null })
    await pending
  }
  return NextResponse.json(cached!.data, { headers: { 'Cache-Control': 'private, no-store' } })
}
