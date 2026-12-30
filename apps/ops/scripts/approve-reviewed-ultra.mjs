// Offline only. Sign the final, media-linked chart before compiling the transport bundle.
// No keys are sent to the browser or the admin service.
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function approveChart(chart, privateKey, expectedHash, expires = Date.now() + 12 * 3600_000) {
  const digest = createHash('sha256').update(JSON.stringify(chart)).digest('hex')
  if (digest !== expectedHash || chart.officeApproval !== undefined || !chart.officeReview ||
      !chart.delivery?.local || !chart.source?.processedVideoId || chart.version !== '1.4' ||
      chart.purpose !== 'first-report' || chart.benchmark || privateKey.asymmetricKeyType !== 'ed25519') {
    throw Error('Check the reviewed first report, hosted recording and approved chart digest.')
  }
  const message = 'admin.padellabs.tech/ultra-1.4/reviewed-first-and-season/v1\n' + expires + '\n' + digest
  const signature = sign(null, Buffer.from(message), privateKey).toString('base64url')
  return { ...chart, officeApproval: { expires, signature } }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output, digest] = process.argv.slice(2)
  if (!input || !output || !/^[a-f0-9]{64}$/.test(digest))
    throw Error('Usage: approve-reviewed-ultra.mjs unsigned-chart.json signed-chart.json APPROVED_COMPACT_CHART_SHA256')
  const chart = JSON.parse(readFileSync(input, 'utf8'))
  const key = createPrivateKey(readFileSync(join(homedir(), 'Library', 'Application Support', 'Padel Labs', 'Scouting Office', 'review-approval-v1.pem')))
  writeFileSync(output, JSON.stringify(approveChart(chart, key, digest), null, 2) + '\n', { flag: 'wx', mode: 0o600 })
}
