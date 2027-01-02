import { gzipSync, gunzipSync } from 'node:zlib'
import { isDeepStrictEqual as same } from 'node:util'
import type { PoolClient } from 'pg'
import type { Report } from './report'
import { requireField, sha } from './standard14'
import targets from './protected-targets.json'

export function targetFor(id: string) {
  return Object.hasOwn(targets, id) ? targets[id as keyof typeof targets] : undefined
}

export function requireRevision(r: Report) {
  const target = targetFor(r.matchId)
  const evidence = r.evidence
  requireField(target && r.videoId === target.videoId && evidence?.chart.officeReview &&
    evidence.chart.officeApproval && evidence.delivery.local && !evidence.delivery.parent &&
    same(evidence.delivery.protectedParent, target) && r.file.includeBallTracking === true,
    'Choose a signed replacement for the exact saved report and recording.')
  return target
}

// Preserve PostgreSQL's entire canonical row including timestamps and attribution.
// JSON.parse/stringify of individual columns can lose timestamp or numeric precision.
export async function savedParent(db: PoolClient, report: Report, user: string, lock: boolean) {
  const target = requireRevision(report)
  const { rows } = await db.query(
    `SELECT to_jsonb(s)::text AS snapshot FROM public.operator_video_scouting_sessions s
     WHERE s.match_id=$1 AND s.revision=$2 AND s.creator_user_id::text=$3
       AND s.assigned_scouter_user_id::text=$3 AND s.updated_by_user_id::text=$3
       AND s.write_id::text IS DISTINCT FROM $4
       AND NOT EXISTS (SELECT 1 FROM public.operator_scouting_sessions WHERE match_id=$1)
       AND NOT EXISTS (SELECT 1 FROM public.operator_video_scouting_ultra_sources WHERE match_id=$1)
     ${lock ? 'FOR UPDATE OF s NOWAIT' : ''}`, [report.matchId,target.revision,user,report.runId])
  const snapshot = rows[0]?.snapshot
  requireField(rows.length === 1 && typeof snapshot === 'string' &&
    sha(snapshot) === target.sessionSHA256 && same(JSON.parse(snapshot).players, report.players),
    'The protected scout, assignment or roster changed. Refresh before reviewing.')
  return snapshot as string
}

export function recoverOriginal(id: string, archive: Buffer, expected: string) {
  const target = targetFor(id)
  requireField(target && sha(archive) === expected, 'Original archive checksum mismatch.')
  const record = JSON.parse(gunzipSync(archive, {maxOutputLength: 64_000_000}).toString())
  const snapshot = record.protectedOriginal
  requireField(record.version === 1 && typeof snapshot === 'string' && sha(snapshot) === target.sessionSHA256 &&
    JSON.parse(snapshot).match_id === id && JSON.parse(snapshot).revision === target.revision,
    'The original report could not be verified.')
  return snapshot as string
}

export function preserveParent(id: string, archive: Buffer, snapshot: string) {
  const original = JSON.parse(gunzipSync(archive, {maxOutputLength: 64_000_000}).toString())
  requireField(original.version === 1 && original.packet && !original.protectedOriginal,
    'Invalid Ultra archive for revision.')
  const bytes = gzipSync(JSON.stringify({...original, protectedOriginal: snapshot}), {level:4})
  requireField(bytes.length <= 16_000_000 && recoverOriginal(id,bytes,sha(bytes)) === snapshot,
    'Could not preserve the original report.')
  return bytes
}

export async function replaceParent(db: PoolClient, r: Report, user: string, email: string, snapshot: string) {
  const target = requireRevision(r)
  const result = await db.query(
    `UPDATE public.operator_video_scouting_sessions AS s
       SET revision=s.revision+1,write_id=$2,document=$3,score=$4,stats=$5,players=$6,
           updated_by=$7,updated_by_user_id=$8,updated_at=now()
       WHERE s.match_id=$1 AND s.revision=$9 AND to_jsonb(s)::text=$10
       RETURNING revision`,
    [r.matchId, r.runId, JSON.stringify(r.document), JSON.stringify(r.score), JSON.stringify(r.stats),
      JSON.stringify(r.players),email,user,target.revision,snapshot])
  requireField(result.rows.length === 1 && result.rows[0].revision === target.revision+1,
    'The report changed. The revision was rolled back.')
  return result
}
