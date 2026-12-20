// src/app/api/cron/enrich-articles/route.ts
// Runs every 15 minutes. Picks up to 20 articles where enrichment_status='pending',
// newest first. One OpenAI request per article includes all translations.

import { NEWS_MODEL, NewsProviderUnavailable } from '@/lib/news-openai'
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'
import { logOpsEvent } from '@/lib/ops-logger'
import { fetchFeatureFlag, FLAG_KEYS, resolveFlag } from '@/lib/feature-flags'
import {
  fetchArticleBody,
  enrichArticle,
  linkEntitiesToArticle,
  insertArticleTopics,
} from '@/lib/article-enrichment'

export const maxDuration = 300        // 5 min — 20 articles × ~10s each
export const dynamic = 'force-dynamic'

const BATCH_SIZE = 20
const MAX_RETRIES = 2

/**
 * Sliding window: by default we only enrich articles published in the last
 * `ENRICHMENT_WINDOW_DAYS` days (default 7). Older articles stay pending
 * indefinitely so we don't drain API budget on stale content. Widen the
 * env var (or set ENRICHMENT_WINDOW_DAYS=36500 for "all-time") once we've
 * validated the pipeline on recent articles.
 *
 * Ordering is newest-first within the window — so brand-new articles always
 * take priority over slightly older ones.
 */
const WINDOW_DAYS = Math.max(1, parseInt(process.env.ENRICHMENT_WINDOW_DAYS ?? '7', 10))

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (
    process.env.CRON_SECRET &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  try {
  const meta = await logOpsEvent('cron:enrich-articles', async () => {
    const supabase = createServerClient()

    // Flag gate
    const flag = await fetchFeatureFlag(supabase, FLAG_KEYS.NEWS_PIPELINE_ENRICHMENT)
    if (!resolveFlag(flag)) {
      return { skipped: 'flag_off' }
    }

    const cutoffIso = new Date(Date.now() - WINDOW_DAYS * 86400_000).toISOString()
    const { data: candidates, error } = await supabase
      .from('articles')
      .select('id, source_url:url, title, source_body, enrichment_retry_count')
      .eq('enrichment_status', 'pending')
      .lt('enrichment_retry_count', MAX_RETRIES + 1)
      .gte('published_at', cutoffIso)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(BATCH_SIZE)

    if (error) {
      throw new Error(`load candidates: ${error.message}`)
    }
    if (!candidates || candidates.length === 0) {
      return { processed: 0, enriched: 0, failed: 0 }
    }

    if (!process.env.OPENAI_API_KEY) throw new NewsProviderUnavailable('OPENAI_API_KEY is not configured')

    let enriched = 0, failed = 0
    for (const article of candidates) {
      try {
        await enrichOne(supabase, article)
        enriched++
      } catch (err) {
        // A provider outage should not exhaust retries for the entire queue.
        if (err instanceof NewsProviderUnavailable) throw err
        const reason = (err as Error).message
        const nextRetry = (article.enrichment_retry_count ?? 0) + 1
        const isFinal = nextRetry >= MAX_RETRIES
        await supabase.from('articles').update({
          enrichment_status: isFinal ? 'failed' : 'pending',
          enrichment_error: reason.slice(0, 500),
          enrichment_retry_count: nextRetry,
        }).eq('id', article.id)
        failed++
      }
    }

    return { processed: candidates.length, enriched, failed }
  })

  return NextResponse.json(meta)
  } catch (e) {
    if (e instanceof NewsProviderUnavailable) {
      return NextResponse.json({ error: e.message }, { status: 503 })
    }
    return NextResponse.json({
      error: 'handler_crashed',
      message: (e as Error).message,
      name: (e as Error).name,
    }, { status: 500 })
  }
}

async function enrichOne(
  supabase: ReturnType<typeof createServerClient>,
  article: { id: string; source_url: string; title: string; source_body: string | null; enrichment_retry_count: number | null },
) {
  // 1. Fetch body (via @extractus/article-extractor — replaces jsdom + Readability,
  //    which had ESM-incompatible transitive deps on Vercel's Node 22)
  const { text: body, title: extractedTitle } = await fetchArticleBody(article.source_url, 15000, article.source_body)
  const headline = extractedTitle ?? article.title

  const enrichedResult = await enrichArticle(headline, body)

  // Insert junctions
  await linkEntitiesToArticle(supabase, article.id, enrichedResult.entities)
  await insertArticleTopics(supabase, article.id, enrichedResult.topics)

  // Mark enriched
  const { error } = await supabase.from('articles').update({
    summary_md: enrichedResult.summary_md,
    summary_translations: enrichedResult.summary_translations,
    enrichment_status: 'enriched',
    enriched_at: new Date().toISOString(),
    enrichment_model: NEWS_MODEL,
    enrichment_error: null,
  }).eq('id', article.id)
  if (error) throw new Error(`db_update: ${error.message}`)
}
