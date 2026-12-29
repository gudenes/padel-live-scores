import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { videoStorage } from '../match-video-storage'
import { approvedDigest, checkComparison } from '../lab-vision/ultra/comparison'
import releases from './approved-match-details.json'
import type { SessionRow } from './intelligence/model'

// Only these explicitly selected editions are active. A comparison publication
// alone never changes Match Detail. Removing its entry restores the saved scout.
type Release = (typeof releases)[keyof typeof releases]
type Edition = { document: unknown; unseen: number[] }
const assets = new Map<string, Promise<Edition>>()
export const approvedIds = Object.keys(releases)

export function approvedRelease(id: string, revision?: number, updated?: Date | string) {
  if (!Object.hasOwn(releases, id)) return
  const r: Release = releases[id as keyof typeof releases]
  if (
    approvedDigest(id) !== r.comparison ||
    (revision !== undefined && revision !== r.revision) ||
    (updated !== undefined && new Date(updated).getTime() !== Date.parse(r.updated))
  )
    return
  return r
}

async function read(id: string, r: Release): Promise<Edition> {
  const { client, Bucket } = videoStorage()
  try {
    const Key = 'scouting-match-details/v1/' + id + '/' + r.hash + '.json.gz'
    const result = await client.send(new GetObjectCommand({ Bucket, Key }), {
      abortSignal: AbortSignal.timeout(12000),
    })
    if (!result.Body || !result.ContentLength || result.ContentLength > 2000000) throw Error('Invalid size')
    const bytes = gunzipSync(await result.Body.transformToByteArray(), { maxOutputLength: 6000000 })
    if (createHash('sha256').update(bytes).digest('hex') !== r.hash) throw Error('Invalid digest')
    const a = JSON.parse(bytes.toString('utf8'))
    if (
      a.format !== 'approved-match-detail/1' ||
      a.matchId !== id ||
      a.comparison !== r.comparison ||
      a.revision !== r.revision ||
      a.updated !== r.updated ||
      a.document?.setup?.processedVideoId !== r.videoId ||
      a.document.rallies.length !== r.points ||
      !r.players.every((player, i) => a.players[i] === player)
    )
      throw Error('Unexpected edition')
    return { document: a.document, unseen: a.unseen }
  } finally {
    client.destroy()
  }
}

// Cache only immutable bytes. Revalidate the manual revision, roster, result and
// hosted recording before selecting an edition. A new edit takes precedence.
export async function activeEdition(id: string, revision?: number, updated?: Date | string) {
  const r = approvedRelease(id, revision, updated)
  if (!r) return
  try {
    await checkComparison({ ...r, matchId: id, players: r.players.map((id) => ({ id, name: '' })) })
    let asset = assets.get(r.hash)
    if (!asset) {
      asset = read(id, r).catch((error) => {
        assets.delete(r.hash)
        throw error
      })
      assets.set(r.hash, asset)
    }
    return await asset
  } catch {
    console.warn('Using saved scouting session because the selected edition could not be verified.', id)
    return
  }
}

export async function selectEditions(rows: SessionRow[]) {
  let retry = false
  // The snapshot loader reserves the remaining pool connections for requests.
  for (const row of rows) {
    if (row.source !== 'video' || row.manual) continue
    const id = row.match_id
    const r = approvedRelease(id, row.revision, row.updated_at)
    if (!r) continue
    const edition = await activeEdition(id, row.revision, row.updated_at)
    if (!edition || !r.players.every((player, i) => row.players[i]?.id === player)) {
      retry = true
      continue
    }
    row.document = edition.document
    // Keep the underlying revision for recording identity. The selected asset
    // has its own cache key and must not inherit manual tracking or assist tags.
    row.write_id = null
    row.edition = r.hash
  }
  return retry
}

export async function activeEditionIds(page?: string[]) {
  const ids = approvedIds.filter((id) => !page || page.includes(id))
  const matches = await Promise.all(ids.map(async (id) => ((await activeEdition(id)) ? id : null)))
  return matches.filter((id): id is string => !!id)
}
