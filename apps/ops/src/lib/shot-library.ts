import { libraryShots, fixedSide, teachingRoles } from './vision-taxonomy'
import { z } from 'zod'
export const grades = ['Unrated', 'Excellent', 'Average', 'Poor'] as const
export const states = ['Pending', 'Reviewed', 'Excluded', 'Archived'] as const
export const phases = ['Ready', 'Set', 'Strike', 'Finish', 'After']
export const measures = [
  'Wrist height',
  'Right knee',
  'Ankle span',
  'Hitting elbow',
]
export const shots = libraryShots
export const key = z.string().regex(/^[A-Za-z0-9_-]{1,48}$/)
const time = z.number().min(0).max(86400)
const angle = z.number().min(0).max(180).nullable()
const length = z.number().min(-10).max(10).nullable()
const pose = z
  .array(
    z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).nullable(),
  )
  .length(17)
const fields = z
  .object({
    id: key,
    shot: z.enum(shots),
    source: z.union([
      z.literal('upload'),
      z.string().regex(/^[a-zA-Z0-9_-]{11}$/),
    ]),
    hand: z.enum(['left', 'right']),
    side: z.enum(['forehand', 'backhand']),
    view: z.string().min(1).max(50),
    scope: z.enum(['Full body', 'Upper body', 'Lower body', 'Hold']),
    cue: z.string().min(1).max(750),
    proposal: z.enum(grades),
    referenceRole: z.enum(teachingRoles).optional(),
    evidenceType: z.string().min(1).max(80),
    start: time,
    end: time,
    times: z.array(time).length(5),
    poses: z.array(pose).length(5),
    values: z.array(z.tuple([length, angle, length, angle])).length(5),
  })
  .strict()
export const clip = fields.refine(
  (c) =>
    (fixedSide(c.shot) ?? c.side) === c.side &&
    (c.referenceRole !== 'Gold reference' ||
      (c.scope === 'Full body' && !['Unknown', 'Other'].includes(c.shot))) &&
    c.end > c.start &&
    c.end - c.start <= 30 &&
    c.times.every(
      (t, i) => t >= c.start && t < c.end && (!i || t > c.times[i - 1]),
    ),
  'Invalid phase order',
)
export const batch = z
  .object({
    schema: z.literal('vision.shots.1'),
    clips: z.array(clip).min(1).max(100),
  })
  .strict()
  .refine(
    (b) => new Set(b.clips.map((c) => c.id)).size === b.clips.length,
    'Duplicate ID',
  )
export const review = z
  .object({
    status: z.enum(states),
    grade: z.enum(grades),
    notes: z.string().trim().max(1200),
  })
  .strict()
  .refine(
    (r) =>
      r.status !== 'Reviewed' || (r.grade !== 'Unrated' && r.notes.length >= 5),
    'Choose a grade and explain the evidence.',
  )
export const corrections = fields.pick({
  shot: true,
  side: true,
  hand: true,
  view: true,
  cue: true,
  proposal: true,
  referenceRole: true,
  times: true,
  values: true,
})
export const change = z
  .object({
    id: key,
    revision: z.number().int().positive(),
    review,
    edits: corrections.optional(),
  })
  .strict()
export type Clip = z.infer<typeof clip>
export type Review = z.infer<typeof review>
export type Analysis = {
  state: 'Queued' | 'Processing' | 'Ready' | 'Failed'
  mode: 'new' | 'attach'
  attempt: number
  message?: string
  warnings?: string[]
  frames?: number
  rate?: number
}
export const sampleSchema = z.object({
  local_s: time,
  pose,
  values: z.tuple([length, angle, length, angle]),
})
export type Sample = z.infer<typeof sampleSchema>
export const poseResult = fields
  .pick({ times: true, poses: true, values: true })
  .extend({
    warnings: z.array(z.string().max(120)).max(12),
    frames: z.number().int().min(11).max(901),
    rate: z.number().min(5).max(30),
  })
export type Entry = {
  analysis?: Analysis | null
  evidence: Clip
  review: Review
  revision: number
  playable: boolean
  bundle: boolean
}
export const pending: Review = {
  status: 'Pending',
  grade: 'Unrated',
  notes: '',
}
export type Details = Entry & {
  samples?: Sample[] | null
  suggestion?: Clip | null
  original: Clip
  history: {
    revision: number
    review: Review
    evidence: Clip
    reviewed_at: string
  }[]
}
export const emptyPose = () => Array.from({ length: 17 }, () => null)
export function working(e: Entry) {
  return e.analysis?.state === 'Queued' || e.analysis?.state === 'Processing'
}
export function corrected(
  original: Clip,
  edits: z.infer<typeof corrections>,
  samples?: Sample[] | null,
) {
  return clip.safeParse({
    ...original,
    ...edits,
    poses: edits.times.map((time, i) =>
      time === original.times[i] && original.poses[i].some(Boolean)
        ? original.poses[i]
        : (samples?.find(
            (s) => Math.abs(s.local_s + original.start - time) < 0.00001,
          )?.pose ?? emptyPose()),
    ),
  })
}
export const mediaUrl = (
  id: string,
  kind: 'video' | 'overlay' | 'track' | 'poster',
) =>
  '/api/internal/shot-library/media?id=' +
  encodeURIComponent(id) +
  '&kind=' +
  kind
