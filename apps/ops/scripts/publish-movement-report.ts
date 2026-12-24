import { pgPool } from '../src/lib/db'
import { localReportDir, publishMovement } from '../src/lib/lab-vision/movement-publication'

async function main() {
  const [jobId, mode = '--local', directory, sourceDir] = process.argv.slice(2)
  if (
    !jobId ||
    !['--local', '--publish'].includes(mode) ||
    (mode === '--publish' && (directory || sourceDir))
  )
    throw Error('Usage: job-id [--local [directory [sourceDir]] | --publish]')
  const result = await publishMovement(
    jobId,
    mode === '--local' ? { directory: directory || localReportDir(), sourceDir } : {},
  )
  if (!result) throw Error('A completed analysis with saved movement and a matching video scout is required.')
  console.log(result)
}
main()
  .catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
  .finally(() => pgPool().end())
