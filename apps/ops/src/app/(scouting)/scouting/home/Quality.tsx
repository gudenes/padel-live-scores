import { pgPool } from '@/lib/db'
import { qualityBand, qualityThresholds } from '@/lib/scouting/data-quality'
import { averageQuality, qualityScores } from './quality-scores'
import { QualityCard } from './QualityCard'
import css from './home.module.css'

export async function Quality({ groups }: { groups: { name: string; ids: string[] }[] }) {
  const ids = [...new Set(groups.flatMap((g) => g.ids))]
  const scores = await qualityScores(pgPool(), ids).catch(() => null)
  if (!scores) {
    return (
      <article className={css.quality}>
        <h2>Avg. data quality</h2>
        <p role="status">Scores unavailable. Refresh to retry.</p>
      </article>
    )
  }
  const summary = averageQuality(ids, scores)
  return (
    <QualityCard
      {...summary}
      target={qualityThresholds.high}
      meeting={ids.filter((id) => (scores[id] ?? -1) >= qualityThresholds.high).length}
      total={ids.length}
      band={summary.average === null ? undefined : qualityBand(summary.average)}
      projects={groups.map((g) => ({
        name: g.name,
        ...averageQuality(g.ids, scores),
        total: g.ids.length,
      }))}
    />
  )
}
