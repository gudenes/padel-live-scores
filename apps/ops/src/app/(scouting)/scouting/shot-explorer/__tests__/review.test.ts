import { afterEach, expect, it, vi } from 'vitest'
import { POST } from '../reel/review/route'
const { auth, recording } = vi.hoisted(() => ({ auth: vi.fn(), recording: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ auth }))
vi.mock('../data', () => ({ recording }))
vi.mock('@/lib/rate-limit', () => ({check: () => ({ allowed: true })}))
vi.mock('@/lib/admin-request-origin', () => ({ hasAdminRequestOrigin: () => true }))
const id = '00000000-0000-0000-0000-000000000001'
const draft = { index: 1, language: 'en', kind: 'player', question: 'Who hits next?', choices: ['Three','Four'], correct: 0 }
const req = (body: object = draft) => new Request('https://example.test/reel/review?match=' + id + '&video=' + id +
  '&rally=r&point=1&revision=2', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
function setup() {
  vi.stubEnv('OPENAI_API_KEY', 'test-key')
  vi.stubEnv('OPENAI_MODEL', 'test-model')
  auth.mockResolvedValue({ user: { id: 'editor', isOperator: true } })
  recording.mockResolvedValue({
    players: ['One', 'Two', 'Three', 'Four'].map(name => ({ name:'First ' + name, id:'secret' })),
    timeline: [{ id:'r', number:1, player:2, shot:'return', outcome:'winner', winner:'b', before:{sets:[{}]} }],
    duration_seconds:10, document: { rallies: [{ id:'r', point:{}, start:{time:1}, end:{time:6},
      observations:{ serve:{ player:0,t:1 } }, touches:[{player:2,order:[],snapshot:{time:3}}] }] },
  })
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks() })
it('does not call the review model for read-only accounts, missing credentials or an unverified moment', async () => {
  const fetcher = setup()
  auth.mockResolvedValueOnce({user:{id:'viewer', isViewer:true}})
  expect((await POST(req())).status).toBe(403)
  expect((await POST(req({...draft, index:10}))).status).toBe(409)
  expect((await POST(req({...draft, choices:['x','X ']}))).status).toBe(400)
  vi.stubEnv('OPENAI_MODEL', '')
  expect((await POST(req())).status).toBe(503)
  vi.stubEnv('OPENAI_MODEL', 'test-model')
  vi.stubEnv('OPENAI_API_KEY','')
  expect((await POST(req())).status).toBe(503)
  expect(fetcher).not.toHaveBeenCalled()
})
it('uses the saved contacts, sends no identifiers or video, and only returns review fields', async () => {
  const fetcher = setup()
  const review = { verdict: 'consistent', reason: 'Third player returns.', suggestion: 'Who takes it?' }
  const model = (result: object) => Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]})
  fetcher.mockResolvedValueOnce(model(review)).mockResolvedValueOnce(model({...review, correct:1}))
  const response = await POST(req())
  expect(await response.json()).toEqual(review)
  const sent = JSON.parse(fetcher.mock.calls[0][1].body)
  expect(sent.store).toBe(false)
  expect(sent.input).not.toMatch(/secret|First |00000000|\.mp4/)
  expect(JSON.parse(sent.input)).toMatchObject({recordedAnswer:'Three', selectedAnswer:'Three'})
  expect((await POST(req())).status).toBe(502)
})

it('only lets the model recommend an available angle and never accepts a rewritten answer', async () => {
  const fetcher = setup()
  const request = () => req({ kind: 'ideas', language: 'en' })
  const model = (result: object) => Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]})
  const good = { pick: 'shot', reason: 'Ask about the return.' }
  fetcher.mockResolvedValueOnce(model(good)).mockResolvedValueOnce(model({...good,pick:'pressure'}))
    .mockResolvedValueOnce(model({...good,correct:1}))
  expect(await (await POST(request())).json()).toEqual(good)
  const sent = JSON.parse(fetcher.mock.calls[0][1].body)
  expect(JSON.parse(sent.input).candidates[0].kind).toBe('shot')
  expect(sent.input).not.toMatch(/secret|First |00000000|\.mp4/)
  expect((await POST(request())).status).toBe(502)
  expect((await POST(request())).status).toBe(502)
})
