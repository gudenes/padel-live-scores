import { HeadObjectCommand } from '@aws-sdk/client-s3'
import { isDeepStrictEqual as same } from 'node:util'
import { pgPool } from '@/lib/db'
import { videoStorage } from '@/lib/match-video-storage'
import { loadResearch } from '@/lib/lab-vision/ultra/research'
import { compile } from '@/lib/lab-vision/ultra/ultra.mjs'
import { predecessorHash } from '@/lib/lab-vision/ultra/tracking-predecessor'
import { sha } from '@/lib/lab-vision/ultra/standard14'
import { sampleRows } from './quality-evidence'
import { ultraCoverage } from './ultra-coverage'
import type { ReviewEvidence } from './data-quality'
import type { ReviewAnnotations } from './review-annotations'
import type { InitialReport } from './report-session'

// Read-only release. The season dashboard separately opts in to one digest.
// Pin the exact reviewed version and the object whose entire contents matched the cut.
const release = {
  // Operator accepted the best-supported readings for this exact digest.
  // Keep the original held list and independent quality evidence intact.
  calls: {
    4: 'Possible Tapia touch near his shin',
    12: 'Pressure on Guichard’s lob was difficult to judge',
    21: 'Possible Blanqué touch at his feet',
    32: 'Tapia may have reached the ball after the second bounce',
    41: 'Blanqué and Guichard’s rackets overlap',
    69: 'Possible Guichard touch on Tapia’s smash',
    72: 'The second bounce is difficult to see',
    93: 'Possible Guichard touch in the corner',
    97: 'Blanqué’s racket and body overlap',
    120: 'Tapia may have touched the ball before the second bounce',
  } as Record<number, string>,
  details: { 35: 'Racket side unknown on the final shot' } as Record<number, string>,
  match: '15cb140c-58a4-4285-b8a4-cbc1f7318734',
  digest: '118a295dba422e09d2657fd54f497f86cebc5d6c6903618285cdfce2b07e56fc',
  freeze: '76d388dc0799dc553997a297eb3ca404f5f79d049d605e28e018e4d8319d707c',
  video: '62d5ce03-a624-5959-bc9a-47ba19f73611',
  source: '0a5b383d4973fb1d1aa170f0a75f965498d3cef17d690644dd94855b7c37ebf5',
  etagHash: '6dcaf8a470861c7a08602c2d68ed8e42d627cfcb36e614e024e089e0f8d7c978',
  bytes: 1539203340,
  job: '6f3481c3-a0e1-5b50-b1f5-5c7b53c4e9c5',
  setup: '2f50c77f466f637d1676f24b2bf5d3691732f4de124ea060fd7db2cc4c236d4e',
  manifest: 'bb72504531de2a5ebaa5e246afa8d7310df741c3c90863e9313154921304418b',
}

export type ProvisionalDetails = {
  notes: ReviewAnnotations
  held: number[]
  gaps: number[]
  jobId: string
  evidence: ReviewEvidence
}

// Used by the signed-in match page and the approved season projection.
export async function provisionalReport(id: string, initial: InitialReport | undefined) {
  if (id !== release.match || initial !== null) return null
  const report = await loadResearch(id)
  if (!report || report.s.digest !== release.digest || report.b.freeze !== release.freeze ||
      !report.s.provisional || !report.b.provisional) return null
  const { c, b, s } = report
  if (c.matchId !== id || c.source.sha256 !== release.source || c.points.length !== 129) return null
  const { rows } = await pgPool().query(`
    SELECT m.status, v.object_key, v.byte_size, v.duration_seconds, j.setup,
      j.result->'viewer'->'manifest' AS manifest,
      ARRAY[m.pair1_player1_id,m.pair1_player2_id,m.pair2_player1_id,m.pair2_player2_id]::text[] AS ids,
      (SELECT jsonb_agg(jsonb_build_object('a',s.pair1_games,'b',s.pair2_games) ORDER BY s.set_number)
        FROM public.sets s WHERE s.match_id=m.id) AS sets
    FROM public.matches m JOIN public.match_video_uploads v ON v.match_id=m.id
    JOIN public.lab_vision_jobs j ON j.video_id=v.id AND j.id=$3 AND j.status='complete'
    WHERE m.id=$1 AND v.id=$2 AND v.match_kind='canonical' AND v.status='ready'
      AND NOT EXISTS (SELECT 1 FROM public.operator_video_scouting_sessions WHERE match_id=m.id)
      AND NOT EXISTS (SELECT 1 FROM public.operator_scouting_sessions WHERE match_id=m.id)
  `, [id, release.video, release.job])
  const row = rows[0]
  const Key = 'matches/canonical/' + id + '/' + release.video + '.mp4'
  if (rows.length !== 1 || row.status !== 'finished' || row.object_key !== Key ||
      Number(row.byte_size) !== release.bytes || Number(row.duration_seconds) !== c.source.duration ||
      !same(row.ids, c.players.map(p => p.id)) || !same(row.sets, c.observedSets) ||
      predecessorHash(row.setup) !== release.setup || predecessorHash(row.manifest) !== release.manifest) return null
  const { client, Bucket } = videoStorage()
  const head = await client.send(new HeadObjectCommand({ Bucket, Key }))
  if (!head.ETag || sha(head.ETag) !== release.etagHash || head.ContentLength !== release.bytes) return null

  // Replay the original before rebinding the media ID on an in-memory copy only.
  const prior = compile(c)
  if (sha(JSON.stringify({ revision: 0, writeId: c.runId, document: prior.document }, null, 2) + '\n')
      !== JSON.parse(b.manifest).sums['admin.json']) return null
  const view = compile({ ...c, source: { ...c.source, processedVideoId: release.video } })
  if (!same(prior.scoreCheckpoints, view.scoreCheckpoints) || !same(prior.ledger, view.ledger) ||
      !same(prior.review, view.review) || !same(view.sets, row.sets) || view.score.phase !== 'finished') return null
  if (!c.points.every(p => p.ending.evidence && p.start >= 0 && p.end > p.start && p.end <= c.source.duration)) return null
  const gaps = c.points.flatMap((p, i) => p.incomplete ? [i + 1] : [])
  const notes: ReviewAnnotations = {}
  for (const n of b.held) {
    const call = release.calls[n]
    const detail = gaps.includes(n) ? 'Serve obscured, strike time estimated' : release.details[n]
    if (!call && !detail) return null
    notes[n] = { call, detail }
  }
  // This digest has an accepted ruling for every held point. Its three
  // incomplete openings are estimates, even though the archive has labels.
  const coverage = ultraCoverage(c, b.held, { accepted: b.held, obscuredServes: gaps })
  const details: ProvisionalDetails = {
    held: b.held, gaps, notes,
    jobId: release.job,
    evidence: { source: 'ultra14', coverage, video: true, tracking: true,
      sample: sampleRows({ rallies: b.reviews.rallies, openings: b.reviews.openings }) },
  }
  const initialReport: InitialReport = {
    source: 'video', canResume: false,
    session: { players: c.players, document: view.document, revision: 2, updated_at: s.published },
  }
  // The replay keeps positive tags only. Preserve explicit negative decisions
  // separately for the reviewed season projection, keyed by point and player.
  const declinedAssists = new Map<number, number>()
  for (const check of view.checks) {
    if (check.decision === 'declined') declinedAssists.set(check.point, check.candidate)
  }
  return { initialReport, details, digest: report.s.digest, declinedAssists }
}
