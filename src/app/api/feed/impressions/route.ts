import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const items = body?.items
  if (!Array.isArray(items) || items.length < 1 || items.length > 50 ||
      items.some(i => !['article', 'video'].includes(i?.type) ||
        typeof i.id !== 'string' || !uuid.test(i.id))) {
    return NextResponse.json({ error: 'Invalid items (1-50)' }, { status: 400 })
  }

  const { error } = await createServerClient().rpc('record_feed_impressions', {
    article_ids: items.filter(i => i.type === 'article').map(i => i.id),
    highlight_ids: items.filter(i => i.type === 'video').map(i => i.id),
  })
  if (error) {
    console.error('Feed impression write failed', error.code)
    return NextResponse.json({ error: 'Impressions unavailable' }, { status: 503 })
  }
  return NextResponse.json({ ok: true })
}
