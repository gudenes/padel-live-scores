import targets from '../../lab-vision/ultra/protected-targets.json'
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

it('recognizes each protected import exactly once and excludes subsequent edits',()=>{
  expect(Object.keys(targets)).toHaveLength(5)
  for(const {videoId,revision} of Object.values(targets)){
    const original={...doc,setup:{processedVideoId:videoId},rallies:[{start:{documentId,videoId}}]}
    expect(scoutVersion({...report,original,revision})).toBeUndefined()
    expect(scoutVersion({...report,original,revision:revision+1})).toBe('1.4')
    expect(scoutVersion({...report,original,revision:revision+2})).toBeUndefined()
  }
})
