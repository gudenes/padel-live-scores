// Populate one real cover per current report, then verify private readback.
import sharp from 'sharp'
import { pgPool } from '../src/lib/db'
import { videoStorage } from '../src/lib/match-video-storage'
import {
  automaticFrame,
  recordingClock,
  automaticKey,
} from '../src/app/(scouting)/scouting/shot-explorer/automatic'
import { readObject } from '../src/app/(scouting)/scouting/shot-explorer/reel-storage'
import {
  imageLimit,
  remoteImage,
  remoteIndex,
} from '../src/app/(scouting)/scouting/shot-explorer/thumbnail-storage'

async function main() {
  if (process.argv[2] !== '--publish') throw Error('Use --publish to warm the private thumbnail cache')
  const { rows } = await pgPool().query(`select v.id,s.revision from operator_video_scouting_sessions s
    join match_video_uploads v on v.match_id=s.match_id and s.document#>>'{setup,processedVideoId}'=v.id::text
    where v.status='ready' and v.match_kind='canonical' and v.duration_seconds>0
    and jsonb_array_length(s.document->'rallies')>0 and jsonb_array_length(s.players)=4 order by v.id`)
  let cursor = 0,
    verified = 0,
    shots = 0
  async function next() {
    while (cursor < rows.length) {
      const { id, revision: r } = rows[cursor++]
      const revision = Number(r)
      try {
        const { times, cover } = await recordingClock(id, revision)
        if (!cover) throw Error('No timed contacts')
        const index = await remoteIndex(id, revision).catch((e) => {
          if (e.$metadata?.httpStatusCode === 404) return null
          throw e
        })
        let bytes: Buffer
        if (index) {
          const key = index.picks.length ? index.picks[0].number + '-cover' : Object.keys(index.images)[0]
          bytes = await remoteImage(id, revision, key)
        } else {
          const created = await automaticFrame(id, revision, cover)
          bytes = await readObject(videoStorage(), automaticKey(id, revision, cover), imageLimit)
          if (!created.equals(bytes)) throw Error('Readback mismatch')
        }
        const meta = await sharp(bytes).metadata()
        if (meta.format !== 'heif' || !meta.width) throw Error('Bad image')
        shots += Array.from(times.keys()).filter((k) => !k.endsWith('-cover')).length
        console.log(
          'Verified',
          ++verified,
          'of',
          rows.length,
          id,
          revision,
          index ? 'published' : 'automatic',
          meta.width,
        )
      } catch (e) {
        console.error('Failed', id, revision, e instanceof Error ? e.message.slice(0, 100) : 'Unknown')
        process.exitCode = 1
      }
    }
  }
  await Promise.all([next(), next()])
  console.log(verified, 'of', rows.length, 'with covers;', shots, 'indexed shots')
}
main()
  .catch((e) => {
    console.error(e.name)
    process.exitCode = 1
  })
  .finally(() => pgPool().end())
