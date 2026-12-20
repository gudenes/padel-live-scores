import { afterEach, describe, it, expect, vi } from 'vitest'
import { enrichArticle } from '../article-enrichment'
import { translateSnippet, translateTitleBundle } from '../snippet-translator'
import { NewsProviderUnavailable, requestNewsText } from '../news-openai'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function mockResponse(text: string, status = 'completed') {
  vi.stubEnv('OPENAI_API_KEY', 'test-only')
  const call = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
    status, output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    usage: { input_tokens: 40, output_tokens: 10 },
  }))
  vi.stubGlobal('fetch', call)
  return call
}

describe('news provider', () => {
  it('uses one structured response for summaries, translations, entities and topics', async () => {
    const article = {
      summary_md: 'Summary', entities: [], topics: [],
      summary_translations: { es: 'Resumen', it: 'Sintesi', pt: 'Resumo', fr: 'Résumé' },
    }
    const call = mockResponse(JSON.stringify(article))
    expect(await enrichArticle('Headline', 'Body')).toEqual(article)
    expect(call).toHaveBeenCalledTimes(1)
    const [url, init] = call.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-only' })
    expect(JSON.parse(String(init.body))).toMatchObject({
      store: false, text: { format: { type: 'json_schema', strict: true } },
    })
  })

  it('rejects missing translations', async () => {
    mockResponse('{"summary_md":"Summary","entities":[],"topics":[]}')
    await expect(enrichArticle('Headline', 'Body')).rejects.toThrow('translation missing')
  })

  it('keeps snippet token counts and omits the original title locale', async () => {
    mockResponse('Final in Uruguay')
    expect(await translateSnippet({ snippet: 'Final en Uruguay', sourceLocale: 'es', targetLocale: 'en' }))
      .toEqual({ translation: 'Final in Uruguay', inputTokens: 40, outputTokens: 10 })
    mockResponse('{"es":"Final","en":"Final","other":"ignored"}')
    const result = await translateTitleBundle({ title: 'Final', sourceLocale: 'es-ES' })
    expect(result.translations).toEqual({ en: 'Final' })
  })

  it('rejects incomplete output and keeps provider error bodies out of the database', async () => {
    mockResponse('partial', 'incomplete')
    await expect(requestNewsText('translate', 'headline', 15)).rejects.toThrow('incomplete')
    vi.stubGlobal('fetch', async () => new Response('private provider details', { status: 429 }))
    await expect(requestNewsText('translate', 'headline', 15))
      .rejects.toEqual(new NewsProviderUnavailable('OpenAI news request failed (HTTP 429)'))
  })
})
