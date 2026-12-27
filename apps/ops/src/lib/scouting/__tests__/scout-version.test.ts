import { expect, it } from 'vitest'
import { scoutVersion } from '../scout-version'

const videoId = 'c087ef11-0737-4311-b381-d5d116eabe36'
const documentId = 'ff03d90e-0b16-43f3-a70e-b9bc36b39019'
const doc = {
  captureMode: 'video', label: 'LabVision Ultra 1.4 / ' + documentId,
  setup: { processedVideoId: videoId }, rallies: [{ start: { documentId, videoId } }],
}
const report = { source: 'video' as const, original: doc, revision: 1 }

it.each(['1.2', '1.3', '1.4'])('recognizes Ultra %s in the original report without any extra requests', version => {
  expect(scoutVersion({ ...report, original: { ...doc, version: 1, label: 'LabVision Ultra ' + version + ' / ' + documentId } })).toBe(version)
})

it('does not attach a version to live, edited, mismatched or unfamiliar documents', () => {
  expect(scoutVersion({ ...report, source: 'admin' })).toBeUndefined()
  expect(scoutVersion({ ...report, revision: 2 })).toBeUndefined()
  for (const fields of [{ captureMode: 'standalone' }, { rallies: [] }, { label: 'LabVision Ultra 1.4' },
    { label: 'LabVision Ultra 1.4 / ' + videoId }, { label: 'LabVision Ultra 1.5 / ' + documentId },
    { setup: { processedVideoId: documentId } }]) {
    expect(scoutVersion({ ...report, original: { ...doc, ...fields } })).toBeUndefined()
  }
})
