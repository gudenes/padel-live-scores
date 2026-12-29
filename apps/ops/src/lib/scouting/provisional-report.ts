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

import { reviewedReleases, reviewedWindow, type Release } from './reviewed-releases'

export type ProvisionalDetails = {
  notes: ReviewAnnotations
  held: number[]
  gaps: number[]
  jobId: string
  evidence: ReviewEvidence
}

// Used by the signed-in match page and the approved season projection.
export async function provisionalReport(id: string, initial: InitialReport | undefined) {
  if (initial !== null || !/^[0-9a-f-]{36}$/.test(id)) return null
  let release = reviewedReleases.find(r => r.match === id)
  if (!release) {
    const { activeApproval } = await import('./office-publication')
    release = (await activeApproval(id))?.release
  }
  return release ? verifyReviewedRelease(release) : null
}

// Internal preview and the published view share every archive, roster and media check.
export async function verifyReviewedRelease(release: Release) {
  const id = release.match
  const report = await loadResearch(id)
  if (!report || report.s.digest !== release.digest || report.b.freeze !== release.freeze ||
      !report.s.provisional || !report.b.provisional) return null
  const { c, b, s } = report
  if (c.matchId !== id || c.source.sha256 !== release.source || c.points.length !== release.points) return null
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
  const gaps = release.obscured
  const reviewed = new Set([...Object.keys(release.calls).map(Number), ...Object.keys(release.details).map(Number), ...gaps])
  if (reviewed.size !== b.held.length || new Set(b.held).size !== reviewed.size ||
      b.held.some(n => !reviewed.has(n) || !c.points[n - 1]) ||
      gaps.some(n => c.points[n - 1]?.contacts[0]?.shot !== 'serve') ||
      c.points.some((p, i) => p.incomplete && !gaps.includes(i + 1))) return null
  const notes: ReviewAnnotations = {}
  for (const n of b.held) {
    const call = release.calls[n]
    const detail = gaps.includes(n) ? 'Serve obscured, strike time estimated' : release.details[n]
    if (!call && !detail) return null
    notes[n] = { call, detail }
  }
  // Some older charts record broadcast cuts on the serve instead of the point.
  // Localize those reviewed cuts for quality scoring without changing the freeze.
  const evidenceChart = {
    ...c,
    points: c.points.map((p, i) => gaps.includes(i + 1) ? { ...p, incomplete: true } : p),
    windows: c.windows?.map(w => reviewedWindow(w, gaps.some(n => {
      const p = c.points[n - 1]
      return !p.incomplete && p.start >= w.start && p.start < w.end
    }), release)),
  }
  const coverage = ultraCoverage(evidenceChart, b.held, { accepted: b.held, obscuredServes: gaps })
  if (!coverage.review?.gapsLocated || coverage.review.openEndings ||
      coverage.review.completePoints + gaps.length !== release.points ||
      coverage.rows[0].missing.length || coverage.rows[1].missing.length) return null
  const details: ProvisionalDetails = {
    held: b.held, gaps, notes,
    jobId: release.job,
    evidence: { source: 'ultra14', coverage, video: true, tracking: true,
      sample: sampleRows({ rallies: b.reviews.rallies, openings: b.reviews.openings }) },
  }
  const initialReport: InitialReport = {
    source: 'video', canResume: false,
    session: { players: c.players, document: view.document, revision: release.revision, updated_at: s.published },
  }
  // The replay keeps positive tags only. Preserve explicit negative decisions
  // separately for the reviewed season projection, keyed by point and player.
  const declinedAssists = new Map<number, number>()
  for (const check of view.checks) {
    if (check.decision === 'declined') declinedAssists.set(check.point, check.candidate)
  }
  return { initialReport, details, digest: report.s.digest, declinedAssists }
}
