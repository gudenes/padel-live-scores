import { protectedImport } from '@/lib/scouting/import-revision'
import { recoverOriginal } from '@/lib/lab-vision/ultra/protected-revision'
import { auth } from '@/lib/auth'
import { pgPool } from '@/lib/db'
import type { ReviewEvidence } from '@/lib/scouting/data-quality'
import { videoUuid } from '@/lib/scouting/match-video'
import { archivedQuality } from '@/lib/scouting/quality-evidence'

export const runtime = 'nodejs'

function response(body: ReviewEvidence | { error: string }, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

// Only the operator's open dialog needs the archive. Keep it out of the
// normal report payload, shared reports and the browser.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = (await auth())?.user
  if (!user?.id || !user.isOperator) return response({ error: 'Operator access required.' }, 403)
  const { id } = await params
  const query = new URL(req.url).searchParams
  const revision = Number(query.get('revision'))
  const video = query.get('video')
  if (!videoUuid.test(id) || !video || !videoUuid.test(video) || !Number.isSafeInteger(revision) || revision < 1)
    return response({ error: 'Invalid report reference.' }, 400)
  try {
    const { rows } = await pgPool().query(
      `SELECT a.run_id IS NOT NULL AS imported, s.write_id::text = a.run_id::text AS original,
              a.archive_gzip, a.archive_sha256, a.freeze_sha256, a.parent_sha256,
              v.status = 'ready' AS video,
              EXISTS (SELECT 1 FROM public.lab_vision_jobs j WHERE j.video_id = v.id
                AND (a.job_id IS NULL OR j.id = a.job_id) AND j.status = 'complete'
                AND j.result->'viewer'->'manifest' IS NOT NULL) AS tracking
       FROM public.operator_video_scouting_sessions s
       LEFT JOIN public.match_video_uploads v ON v.match_id = s.match_id AND v.id = $2 AND v.match_kind = 'canonical'
       LEFT JOIN public.operator_video_scouting_ultra_sources a ON a.match_id = s.match_id AND a.video_id = $2
       WHERE s.match_id = $1 AND s.revision = $3 AND s.document #>> '{setup,processedVideoId}' = $2::uuid::text`,
      [id, video, revision],
    )
    const row = rows[0]
    if (!row) return response({ error: 'Refresh the saved report.' }, 409)
    const replacement = row.imported && row.original && protectedImport(video,revision)
    if (replacement) recoverOriginal(id,Buffer.from(row.archive_gzip),row.archive_sha256)
    const source = !row.imported ? 'unlinked' : row.original && (revision === 1 || replacement) ? 'ultra14' : 'edited'
    return response({
      source,
      ...(source === 'ultra14' ? archivedQuality(id, row) : { sample: [] }),
      video: row.video === true,
      tracking: row.tracking === true,
    })
  } catch {
    return response({ error: 'Review evidence is unavailable.' }, 503)
  }
}
