import { describe, it, expect, vi, afterEach } from 'vitest'
import { defaults } from '../store'
import { runAgent } from '../engine'
import { openAI, type Prompt } from '../provider'
import { settings } from '../types'

const input = () => ({
  profile: 'vision' as const,
  settings: defaults('vision'),
  question: 'Compare my provisional score',
  context: 'One point observed',
  history: [{ question: 'Previous', answer: 'Earlier' }],
  memory: 'Brief replies',
})
function tools(ids = ['K1-1', 'C1'], answer = 'Only one point is visible.') {
  return {
    plan: vi.fn(async (p: Prompt) => ({
      value: { query: 'provisional score', readContext: true },
      inputTokens: p.model ? 10 : 0,
      outputTokens: 4,
    })),
    reply: vi.fn(async (p: Prompt) => ({
      value: { answer, sourceIds: ids },
      inputTokens: p.model ? 20 : 0,
      outputTokens: 7,
    })),
  }
}
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
describe('agent execution', () => {
  it('retrieves on demand, attributes sources and counts both models', async () => {
    const provider = tools(),
      x = input()
    x.settings.citations = true
    x.settings.evidence = 'auto'
    const result = await runAgent(x, provider)
    expect(result).toMatchObject({ blocked: false, inputTokens: 30, outputTokens: 11 })
    expect(result.sources.map((s) => s.id)).toEqual(['C1', 'K1-1'])
    expect(provider.plan.mock.calls[0][0].data).not.toHaveProperty('sources')
    expect(JSON.stringify(provider.plan.mock.calls)).not.toContain(x.context)
    expect(provider.reply.mock.calls[0][0].data).toMatchObject({ preferences: x.memory, history: x.history })
  })
  it('attaches allowed session text even when the planner skips it and never duplicates it', async () => {
    const x = input(),
      p = tools(['C1'])
    x.settings.evidence = 'always'
    p.plan.mockResolvedValueOnce({
      value: { query: '', readContext: false },
      inputTokens: 1,
      outputTokens: 1,
    })
    const out = await runAgent(x, p)
    expect(out.sources.map((s) => s.id)).toEqual(['C1'])
    expect(JSON.stringify(p.plan.mock.calls)).not.toContain(x.context)
    expect(p.reply.mock.calls[0][0].data).toMatchObject({ sources: [{ id: 'C1', text: x.context }] })
    x.settings.blocked = 'one point'
    expect((await runAgent(x, p)).blocked).toBe(true)
    expect(JSON.stringify(p.reply.mock.calls[1][0].data)).not.toContain(x.context)
  })
  it('keeps disabled and blocked inputs away from both models', async () => {
    const x = input(),
      p = tools(['K1'])
    Object.assign(x.settings, { history: 0, recall: false, evidence: 'off', blocked: 'forbidden' })
    x.settings.documents[0].pinned = true
    x.settings.documents.push(
      { title: 'Unused', enabled: false, content: 'Hidden', pinned: false },
      { title: 'Forbidden', content: 'Filtered', enabled: true, pinned: true },
    )
    const result = await runAgent(x, p)
    expect(p.plan).not.toHaveBeenCalled()
    expect(result.blocked).toBe(false)
    const data = JSON.stringify(p.reply.mock.calls[0][0].data)
    for (const s of ['Hidden', 'Filtered', x.memory, x.context, 'Earlier']) expect(data).not.toContain(s)
  })
  it('blocks before invocation with folded accents and spaces', async () => {
    const x = input(),
      p = tools()
    x.settings.blocked = 'PROVISIONÁL   SCORE'
    expect((await runAgent(x, p)).blocked).toBe(true)
    expect(p.plan).not.toHaveBeenCalled()
    expect(p.reply).not.toHaveBeenCalled()
  })
  it.each([
    ['made-up ID', ['K12'], 'Answer'],
    ['uncited', [], 'Answer'],
    ['link', ['C1'], 'https://example.com'],
    ['phrase', ['C1'], 'secret'],
  ] as const)('rejects %s without returning the draft', async (_, ids, answer) => {
    const x = input()
    x.settings.citations = true
    x.settings.blocked = 'secret'
    const out = await runAgent(x, tools([...ids], answer))
    expect(out.blocked).toBe(true)
    expect(out.sources).toEqual([])
    expect(out.answer).not.toContain(answer)
  })
  it('stops without a reply model if evidence is required but missing', async () => {
    const x = input(),
      p = tools()
    Object.assign(x.settings, { search: false, evidence: 'off', citations: true })
    expect((await runAgent(x, p)).blocked).toBe(true)
    expect(p.reply).not.toHaveBeenCalled()
  })
  it('rejects an unapproved model and oversized pinned inputs', async () => {
    const x = input()
    x.settings.decision = 'https://other.invalid/'
    await expect(runAgent(x, tools())).rejects.toThrow('allowed')
    Object.assign(x.settings.documents[0], { pinned: true, content: 'x'.repeat(8001) })
    expect(settings.safeParse(x.settings).success).toBe(false)
  })
  it('uses only structured messages and discards provider internals', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'fake')
    const fetcher = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({
        status: 'completed',
        output: [
          { type: 'reasoning', text: 'private' },
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify({ answer: 'A cue', sourceIds: [] }) }],
          },
        ],
        usage: { input_tokens: init.body ? 1 : 0, output_tokens: 2 },
      }),
    )
    vi.stubGlobal('fetch', fetcher)
    const out = await openAI.reply({
      data: {},
      instructions: 'Guide',
      signal: new AbortController().signal,
      model: 'example',
    })
    expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toMatchObject({
      store: false,
      text: { format: { strict: true } },
    })
    expect(out).toEqual({ value: { answer: 'A cue', sourceIds: [] }, inputTokens: 1, outputTokens: 2 })
  })
})
