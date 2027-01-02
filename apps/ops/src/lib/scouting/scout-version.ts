import { protectedImport } from './import-revision'
import { videoUuid } from './match-video'

export const ULTRA_VERSIONS = ['1.2', '1.3', '1.4'] as const
export type UltraVersion = (typeof ULTRA_VERSIONS)[number]

// Read the version from the imported scouting document. Its numeric version
// identifies the common video schema. A separate research run may be newer.
export function scoutVersion(report: {
  source: 'video' | 'admin'
  revision: number
  original: unknown
}): UltraVersion | undefined {
  if (report.source !== 'video') return
  const doc = report.original as {
    captureMode?: string
    label?: string
    setup?: { processedVideoId?: string }
    rallies?: { start?: { documentId?: string; videoId?: string } }[]
  } | null
  const video = doc?.setup?.processedVideoId
  if (report.revision !== 1 && (!protectedImport(video, report.revision) ||
    !doc?.label?.startsWith('LabVision Ultra 1.4 / '))) return
  const first = doc?.rallies?.[0]?.start
  if (doc?.captureMode !== 'video' || !video || !videoUuid.test(video) ||
    !first?.documentId || !videoUuid.test(first.documentId) || first.videoId !== video) return
  return ULTRA_VERSIONS.find(v => doc.label === 'LabVision Ultra ' + v + ' / ' + first.documentId)
}
