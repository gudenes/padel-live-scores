import { z } from 'zod'

export const profiles = ['admin', 'vision', 'hub'] as const
export type Profile = (typeof profiles)[number]
export const modelID = z.string().regex(/^[a-zA-Z0-9._:/-]{1,100}$/)
const document = z
  .object({
    title: z.string().trim().min(1).max(120),
    content: z.string().trim().min(1).max(40000),
    enabled: z.boolean(),
    pinned: z.boolean(),
  })
  .strict()
export const settings = z
  .object({
    decision: modelID,
    reply: modelID,
    instructions: z.string().trim().min(1).max(6000),
    guidance: z.string().max(4000),
    toolGuidance: z.string().max(2000),
    history: z.number().int().min(0).max(8),
    recall: z.boolean(),
    search: z.boolean(),
    evidence: z.enum(['off', 'auto', 'always']),
    citations: z.boolean(),
    maxSources: z.number().int().min(1).max(6),
    blocked: z.string().max(1200),
    documents: z.array(document).max(30),
  })
  .strict()
  .superRefine((s, ctx) => {
    const size = (pinned: boolean) =>
      s.documents.filter((d) => d.pinned === pinned).reduce((n, d) => n + d.content.length, 0)
    if (size(true) > 8000 || size(false) > 180000)
      ctx.addIssue({
        code: 'custom',
        message: 'Limit pinned text to 8,000 and searchable text to 180,000 characters.',
      })
  })
export type Settings = z.infer<typeof settings>
const profile = z.enum(profiles)
export const turn = z
  .object({ question: z.string().trim().min(1).max(2000), answer: z.string().max(5000) })
  .strict()
export type Turn = z.infer<typeof turn>
export const requestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('load'),
      profile,
      revision: z.number().int().positive().max(2147483647).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('save'),
      profile,
      settings,
      revision: z.number().int().min(0).max(2147483646),
    })
    .strict(),
  z.object({ action: z.literal('memory'), profile, content: z.string().trim().max(2000) }).strict(),
  z
    .object({
      action: z.literal('run'),
      profile,
      settings: settings.optional(),
      question: turn.shape.question,
      context: z.string().max(10000),
      history: z.array(turn).max(8),
    })
    .strict(),
])
export type StudioRequest = z.infer<typeof requestSchema>
export type RunRequest = Extract<StudioRequest, { action: 'run' }>
export type Snapshot = {
  settings: Settings
  revision: number
  versions: { revision: number; created_at: string }[]
  memory: string
  models: string[]
  ready: boolean
}
export type Source = { id: string; title: string; text: string }
export type Trace = { step: string; summary: string; detail: unknown; ms?: number; model?: string }
export type Result = {
  answer: string
  trace: Trace[]
  sources: Source[]
  blocked: boolean
  inputTokens: number
  outputTokens: number
  elapsed: number
}
export class StudioError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
