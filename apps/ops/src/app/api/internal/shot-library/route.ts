import { libraryContact } from '@/lib/vision-taxonomy'
import type { Entry } from '@/lib/shot-library'
import { z } from 'zod'
import { drainShots } from '@/lib/shot-library-extraction'
import { retryShot } from '@/lib/shot-library-sql'
import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { jobBody, jobJson as json } from '@/lib/lab-vision-jobs'
import { check } from '@/lib/rate-limit'
import { pgPool } from '@/lib/db'
import { batch, change, key, corrected } from '@/lib/shot-library'
import {
  listShots,
  importShots,
  reviewShot,
  loadShot,
  history,
  correctShot,
} from '@/lib/shot-library-sql'

export const runtime = 'nodejs'
function classified(e: Entry) {
  return { ...e, classification: libraryContact(e.evidence) }
}
async function handle(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !user.isOperator)
    return json({ error: 'Administrator access required.' }, 403)
  const read = req.method === 'GET'
  if (!read && !hasAdminRequestOrigin(req))
    return json({ error: 'Invalid origin.' }, 403)
  if (!check('shot-library:' + user.id, 90, 60000).allowed)
    return json({ error: 'Please wait before retrying.' }, 429)
  try {
    const clipId = new URL(req.url).searchParams.get('id')
    if (read && clipId !== null) {
      if (!key.safeParse(clipId).success)
        return json({ error: 'Invalid clip ID.' }, 400)
      const item = (await pgPool().query(loadShot, [clipId])).rows[0]
      if (!item) return json({ error: 'Clip not found.' }, 404)
      return json({
        ...classified(item),
        history: (await pgPool().query(history, [clipId])).rows,
      })
    }
    if (read)
      return json({
        items: (await pgPool().query(listShots)).rows.map(classified),
      })
    const importing = req.method === 'POST'
    const body = await jobBody(req, importing ? 1500000 : 12000).catch(
      () => null,
    )
    if (importing) {
      const parsed = batch.safeParse(body)
      if (!parsed.success)
        return json(
          {
            error:
              'Invalid reference batch. Check the schema, clip IDs and phase times.',
          },
          400,
        )
      const result = await pgPool().query(importShots, [
        JSON.stringify(parsed.data.clips),
        user.id,
      ])
      return json({ inserted: result.rows.length })
    }
    if (req.method === 'PUT') {
      const retry = z
        .object({ id: key, revision: z.number().int().positive() })
        .strict()
        .safeParse(body)
      if (!retry.success) return json({ error: 'Invalid retry.' }, 400)
      const row = (
        await pgPool().query(retryShot, [
          retry.data.id,
          retry.data.revision,
          user.id,
        ])
      ).rows[0]
      if (!row) return json({ error: 'Reload this clip before retrying.' }, 409)
      if (process.env.VISION_SHOT_KEY) void drainShots()
      return json(classified(row))
    }
    const parsed = change.safeParse(body)
    if (!parsed.success)
      return json(
        { error: 'Invalid review. Reviewed clips need a grade and evidence.' },
        400,
      )
    const { id, revision, review, edits } = parsed.data
    const values = [id, revision, JSON.stringify(review), user.id]
    if (edits) {
      const current = (await pgPool().query(loadShot, [id])).rows[0]
      if (!current || current.revision !== revision)
        return json(
          { error: 'Clip changed. Reload to review the latest version.' },
          409,
        )
      const next = corrected(
        { ...current.original, referenceRole: current.evidence.referenceRole },
        edits,
        current.samples,
      )
      if (!next.success || review.notes.length < 5)
        return json(
          {
            error:
              'Check the five phase times and explain your changes in the notes.',
          },
          400,
        )
      values.push(JSON.stringify(next.data))
    }
    const result = await pgPool().query(
      edits ? correctShot : reviewShot,
      values,
    )
    return result.rows[0]
      ? json(classified(result.rows[0]))
      : json({ error: 'Clip changed or held. Reload before reviewing.' }, 409)
  } catch {
    return json(
      {
        error:
          'Shot library unavailable. Check the database migration and connection.',
      },
      503,
    )
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as PUT }
