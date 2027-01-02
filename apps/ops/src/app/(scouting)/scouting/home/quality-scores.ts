import { readFile, mkdir, writeFile } from 'node:fs/promises'
import type { Pool } from 'pg'
import { qualitySummary } from '@/lib/scouting/data-quality'
import { archivedQuality, type QualityArchive } from '@/lib/scouting/quality-evidence'
import { savedReport, type SavedSession } from '@/lib/scouting/saved-report'

type Receipt = { match_id: string; archive_sha256: string }
type Scores = Record<string, number | null>
type Db = Pick<Pool, 'query'>
const localCache = process.env.NODE_ENV === 'development' && process.env.PADEL_LOCAL_PREVIEW === '1'
const root = '.local/quality-v2'
const unavailable = new Map<string, number>()
const memory = new Map<string, number | null>()
const keyFor = (row: Receipt) => row.match_id + '-' + row.archive_sha256

// Restrict eligibility to the current, original Match Detail revision, as in
// video-scouting/[id]/quality. An edit or replacement drops the cached score.
const current = `from public.operator_video_scouting_sessions s
 join public.operator_video_scouting_ultra_sources a on a.match_id=s.match_id
 and a.video_id::text=s.document #>> '{setup,processedVideoId}'
 where s.revision=1 and s.write_id::text=a.run_id::text
 and s.score->>'phase'='finished' and s.match_id=any($1::uuid[])`

export function averageQuality(ids: string[], scores: Scores) {
  const values = [...new Set(ids)].flatMap((id) =>
    typeof scores[id] === 'number' ? [scores[id] as number] : [],
  )
  return {
    count: values.length,
    average: values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null,
  }
}

async function cached(key: string) {
  if ((unavailable.get(key) ?? 0) > Date.now()) return null
  if (memory.has(key)) return memory.get(key)
  if (localCache && /^[\da-f-]{36}-[\da-f]{64}$/i.test(key)) {
    try {
      const score = JSON.parse(await readFile(root + '/' + key + '.json', 'utf8'))
      if (score === null || (Number.isInteger(score) && score >= 0 && score <= 100))
        return score as number | null
    } catch {
      /* First read or an incomplete cache entry. */
    }
  }
}

export async function qualityScores(db: Db, ids: string[]) {
  const scores: Scores = {}
  if (!ids.length) return scores
  const { rows } = await db.query<Receipt>('select s.match_id,a.archive_sha256 ' + current, [ids])
  const missing: string[] = []
  await Promise.all(
    rows.map(async (row) => {
      const score = await cached(keyFor(row))
      if (score === undefined) missing.push(row.match_id)
      else scores[row.match_id] = score
    }),
  )
  if (missing.length && localCache) await mkdir(root, { recursive: true })
  // Read small batches on first use. Never cache or send archive contents to Home.
  for (let start = 0; start < missing.length; start += 3) {
    const batch = await db.query<Receipt & QualityArchive & SavedSession>(
      'select s.match_id,s.players,s.document,s.revision,s.updated_at,a.archive_sha256,a.archive_gzip,a.freeze_sha256,a.parent_sha256 ' +
        current,
      [missing.slice(start, start + 3)],
    )
    for (const row of batch.rows) {
      const key = keyFor(row)
      try {
        const { coverage, sample } = archivedQuality(row.match_id, row)
        const points = savedReport(row, 'video').model.tracking.timeline.length
        const { score } = qualitySummary(
          { points, rows: coverage.rows },
          { source: 'ultra14', coverage, sample, video: true, tracking: false },
        )
        scores[row.match_id] = score
        if (memory.size >= 1000) memory.delete(memory.keys().next().value!)
        memory.set(key, score)
        if (localCache && /^[\da-f-]{36}-[\da-f]{64}$/i.test(key))
          await writeFile(root + '/' + key + '.json', JSON.stringify(score), { mode: 0o600 })
      } catch {
        unavailable.set(key, Date.now() + 5 * 60_000)
        console.warn('A scouting quality score could not be loaded for Home')
      }
    }
  }
  return scores
}
