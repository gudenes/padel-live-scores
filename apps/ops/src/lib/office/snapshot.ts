import { z } from 'zod'

const count = z.number().int().nonnegative()
const label = z.string().max(100)
const desk = z.strictObject({
  name: label.min(1), previous: label,
  match: label,
  stage: label,
  active: z.boolean(),
  attention: z.boolean(),
  progress: label,
  percent: z.number().int().min(0).max(100).nullable(),
  unit: label,
  changed: count.nullable(),
  seconds: z.number().nonnegative().nullable(),
  duration: z.number().positive().nullable(),
  points: count.nullable(),
  shots: count.nullable(),
  model: label,
  effort: label,
})

const durations = z.array(count).length(6)
const pipeline = z.strictObject({
  stages: z.array(z.strictObject({
    name: label, role: label, done: count, waiting: count, blocked: count, active: count,
    elapsed: count, wait: count, owners: z.array(label).max(20),
  })).length(6),
  matches: z.array(z.tuple([label,z.number().int().min(-1).max(5),label,label,
    z.string().regex(/^[01]{6}$/),z.boolean(),durations,durations])).max(200),
})

export const snapshot = z.strictObject({
  pipeline,
  sent: count,
  checkpoint: count,
  agents: count.max(6),
  desks: z.array(desk).length(6),
  totals: z.strictObject({ charted: count, vision: count, published: count, total: count }),
})
export type Snapshot = z.infer<typeof snapshot>
