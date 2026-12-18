import { auth } from '@/lib/auth'
import { hasAdminRequestOrigin } from '@/lib/admin-request-origin'
import { check } from '@/lib/rate-limit'
import { requestSchema, StudioError } from '@/lib/agent-studio/types'
import { version, save, versions, preferences, setPreferences } from '@/lib/agent-studio/store'
import { checkModels, models } from '@/lib/agent-studio/provider'
import { runAgent } from '@/lib/agent-studio/engine'

export const runtime = 'nodejs'
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
async function body(req: Request) {
  const reader = req.body?.getReader()
  if (!reader) throw new StudioError('Expected request body.')
  let bytes = 0,
    text = ''
  const decoder = new TextDecoder()
  for (;;) {
    const piece = await reader.read()
    if (piece.done) break
    bytes += piece.value.byteLength
    if (bytes > 1024 * 1024) {
      await reader.cancel()
      throw new StudioError('Request exceeds 1 MB.', 413)
    }
    text += decoder.decode(piece.value, { stream: true })
  }
  try {
    return JSON.parse(text + decoder.decode())
  } catch {
    throw new StudioError('Malformed JSON.')
  }
}

export async function POST(req: Request) {
  const user = (await auth())?.user
  if (!user?.id || !user.isOperator) return json({ error: 'Operator access required.' }, 403)
  if (!hasAdminRequestOrigin(req)) return json({ error: 'Invalid origin.' }, 403)
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return json({ error: 'JSON required.' }, 415)
  if (!check('studio:' + user.id, 90, 60000).allowed)
    return json({ error: 'Too many requests. Wait a minute.' }, 429)
  try {
    const request = requestSchema.safeParse(await body(req))
    if (!request.success) {
      const issue = request.error.issues[0]
      return json({ error: [issue.path.join('.'), issue.message].filter(Boolean).join(' — ') }, 400)
    }
    const input = request.data,
      profile = input.profile
    if (input.action === 'load') {
      const config = await version(profile, input.revision)
      return json({
        ...config,
        versions: await versions(profile),
        memory: await preferences(profile, user.id),
        models: models(),
        ready: !!process.env.OPENAI_API_KEY,
      })
    }
    if (input.action === 'save') {
      checkModels(input.settings)
      const revision = await save(profile, user.id, input.revision, input.settings)
      return json({ revision })
    }
    if (input.action === 'memory') {
      await setPreferences(profile, user.id, input.content)
      return json({ memory: input.content })
    }
    if (!check('studio-run:' + user.id, 12, 60000).allowed)
      return json({ error: 'Run limit reached. Wait a minute.' }, 429)
    const config = input.settings ?? (await version(profile)).settings
    return json(
      await runAgent({
        ...input,
        settings: config,
        memory: config.recall ? await preferences(profile, user.id) : '',
        signal: req.signal,
      }),
    )
  } catch (e) {
    if (e instanceof StudioError) return json({ error: e.message }, e.status)
    return json(
      { error: 'Agent Studio could not complete this request. Check the database setup and try again.' },
      503,
    )
  }
}
