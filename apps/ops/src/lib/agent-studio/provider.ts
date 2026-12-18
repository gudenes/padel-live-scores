import { z } from 'zod'
import { modelID, StudioError, Settings } from './types'

export function models() {
  const configured =
    process.env.AGENT_STUDIO_MODELS ||
    [process.env.OPENAI_MODEL, 'gpt-4.1-mini', 'gpt-4.1'].filter(Boolean).join(',')
  const allowed = [
    ...new Set(
      configured
        .split(',')
        .map((m) => m.trim())
        .filter((m) => modelID.safeParse(m).success),
    ),
  ].slice(0, 20)
  if (!allowed.length) throw new StudioError('No valid models are configured on the server.', 503)
  return allowed
}
export function checkModels(s: Settings) {
  if (![s.decision, s.reply].every((m) => models().includes(m)))
    throw new StudioError('Choose a model allowed on this server.')
}

const plan = z.object({ query: z.string().max(250), readContext: z.boolean() }).strict()
const answer = z
  .object({ answer: z.string().trim().min(1).max(5000), sourceIds: z.array(z.string().max(24)).max(12) })
  .strict()
type Plan = z.infer<typeof plan>
type Answer = z.infer<typeof answer>
type Generation<T> = { value: T; inputTokens: number; outputTokens: number }
export type Prompt = { model: string; instructions: string; data: unknown; signal: AbortSignal }
export type Provider = {
  plan: (prompt: Prompt) => Promise<Generation<Plan>>
  reply: (prompt: Prompt) => Promise<Generation<Answer>>
}

// This adapter owns the wire format and credentials. Model IDs can never change the request origin.
async function generate<T>(prompt: Prompt, schema: z.ZodType<T>, name: string): Promise<Generation<T>> {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new StudioError('OpenAI is not configured on the admin server.', 503)
  const format = z.toJSONSchema(schema, { target: 'draft-7' })
  // Keep bounds in the local validator for models supporting only a subset of JSON Schema.
  const wire = JSON.parse(
    JSON.stringify(format, (key, v) =>
      ['$schema', 'minLength', 'maxLength', 'maxItems'].includes(key) ? undefined : v,
    ),
  )
  let response: Response
  try {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: prompt.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: prompt.model,
        store: false,
        instructions: prompt.instructions,
        input: [{ role: 'user', content: JSON.stringify(prompt.data) }],
        max_output_tokens: name === 'source_plan' ? 500 : 1500,
        text: { format: { type: 'json_schema', name, strict: true, schema: wire } },
      }),
    })
  } catch {
    throw new StudioError('The model could not be reached. Retry the run.', 502)
  }
  if (!response.ok)
    throw new StudioError(
      response.status === 429
        ? 'OpenAI quota or rate limit reached.'
        : 'OpenAI rejected the request (HTTP ' +
            response.status +
            '). Check the selected model and API setup.',
      502,
    )
  try {
    const result = await response.json()
    if (result.status !== 'completed') throw Error()
    const parts = result.output
      .filter((o: { type: string }) => o.type === 'message')
      .flatMap((o: { content: unknown[] }) => o.content)
    const text = parts
      .filter((o: { type: string }) => o.type === 'output_text')
      .map((o: { text: string }) => o.text)
      .join('')
    return {
      value: schema.parse(JSON.parse(text)),
      inputTokens: Number(result.usage?.input_tokens || 0),
      outputTokens: Number(result.usage?.output_tokens || 0),
    }
  } catch {
    throw new StudioError(
      'No complete structured answer was returned. Narrow the question or try another model.',
      502,
    )
  }
}

export const openAI: Provider = {
  plan: (p) => generate(p, plan, 'source_plan'),
  reply: (p) => generate(p, answer, 'coach_answer'),
}
