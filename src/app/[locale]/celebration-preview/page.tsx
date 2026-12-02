import { notFound } from 'next/navigation'
import CelebrationPreview from './preview'
import { readLocalWeeklyAwards } from '@/lib/local-weekly-awards'
import { selectWeeklyAward } from '@/lib/play-weekly-award'
import { createServiceClient } from '@/lib/supabase'

export const metadata = { title: 'Weekly champion · Local preview', robots: { index: false, follow: false } }

export default async function Page() {
  if (process.env.NODE_ENV !== 'development') notFound()
  const award = selectWeeklyAward(await readLocalWeeklyAwards(), 0)
  if (!award) notFound()
  const { data } = await createServiceClient().from('profiles').select('display_name').eq('id', award.winnerUserId).maybeSingle()
  if (!data?.display_name) notFound()
  return <CelebrationPreview award={{ ...award, winnerName: data.display_name, isWinner: false }} />
}
