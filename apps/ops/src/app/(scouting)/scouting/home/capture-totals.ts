export type Capture = {
  tracking?: Tracking | null
  reports: number
  outcomes: number
  timing: number
  openings: number
  contacts: number
  annotations: number
}
export function captureTotal(c: Capture) {
  return c.outcomes + c.timing + c.openings + c.contacts + c.annotations
}

export type Tracking = { reports: number; playerSeconds: number; poses: number; minHz: number; maxHz: number }
export const coordinatesPerPose = 17 * 2
export const poseAverage = (data: Tracking) =>
  data.reports ? (data.poses * coordinatesPerPose) / data.reports : 0

export function captureBreakdown(c: Capture) {
  const fields = c.reports ? captureTotal(c) / c.reports : 0
  const tracking = c.tracking?.reports === c.reports && c.reports ? c.tracking : null
  const coordinates = tracking ? poseAverage(tracking) : 0
  return { tracking, fields, coordinates, total: fields + coordinates }
}
