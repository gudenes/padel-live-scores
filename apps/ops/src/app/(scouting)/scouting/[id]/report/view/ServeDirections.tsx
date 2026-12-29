'use client'

import { useMemo } from 'react'
import type { ReportView } from '@/lib/scouting/report-view'
import { savedRallies } from '@/lib/scouting/intelligence/profile-rallies'
import { summarizeProfile, isProfilePoint } from '@/lib/scouting/intelligence/profile-analysis'
import { openingOptions } from '@/lib/scouting/opening'
import TacticalAnalysis from '../../../players/analysis/TacticalAnalysis'
import { RallyPlayerPicker } from './RallyShots'
import css from './rally-shots.module.css'

export default function ServeDirections({
  data,
  scope,
  player,
  onPlayer,
}: {
  data: ReportView
  scope: string
  player: number | null
  onPlayer: (index: number | null) => void
}) {
  const d = data.scopes[scope]
  const { analysis, known, total, depth } = useMemo(() => {
    const unknown = new Set(d.unknownServerIds)
    const rallies = savedRallies(d.points, d.contacts.log, (p) => unknown.has(p.id))
    const slots = player == null ? data.players.map((_, i) => i) : [player]
    // Each point contributes once for its server and once for its receiver.
    const analysis = summarizeProfile(slots.map((slot) => ({ id: 'match', stage: scope, slot, rallies })))
    const openings = new Map(d.points.map((p) => [p.id, p.opening]))
    const depth = { short: 0, medium: 0, deep: 0 }
    for (const p of rallies) {
      if (!p.id || !p.side || !slots.includes(p.server) || !isProfilePoint(p)) continue
      const o = openings.get(p.id)
      const y = o?.bounceY
      const band =
        o?.serveDepth ??
        (y != null && y >= 0 && y <= 6.95
          ? openingOptions.serveDepth[Math.min(2, Math.floor((3 * y) / 6.95))]
          : null)
      if (band) depth[band]++
    }
    const total = analysis.serve.reduce((n, r) => n + r.count, 0)
    const known = analysis.serve.reduce((n, r) => (r.zone === 'unknown' ? n : n + r.count), 0)
    return { analysis: { ...analysis, source: 'Match Detail' }, known, total, depth }
  }, [d, player, scope, data.players])
  const depths = depth.short + depth.medium + depth.deep
  return (
    <section className={'panel ' + css.shell} aria-label="Serve and return analysis">
      <RallyPlayerPicker
        players={data.players}
        player={player ?? -1}
        select={(i) => onPlayer(i < 0 ? null : i)}
        label="Serve and return player"
      />
      <div className={css.serveSummary} role="status">
        <span>
          <strong>Serve direction</strong>{' '}
          {total ? known + ' of ' + total + ' identified' : 'No eligible serves'}
        </span>
        <span>
          <strong>Depth</strong>{' '}
          {depths
            ? depth.short + ' short · ' + depth.medium + ' medium · ' + depth.deep + ' deep'
            : 'Not recorded'}
        </span>
        {!!total && !known && (
          <span>
            T, middle and wide were not recorded. Win rates below cover all points on each side.
          </span>
        )}
      </div>
      <TacticalAnalysis
        data={analysis}
        matchScope={scope === 'all' ? 'Full match' : 'Set ' + (Number(scope) + 1)}
      />
    </section>
  )
}
