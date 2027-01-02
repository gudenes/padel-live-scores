import Link from 'next/link'
import { redirect } from 'next/navigation'
import { scoutingSession } from '@/lib/scouting/request-session'
import { canViewReports } from '@/lib/scouting-permissions'
import { library, loadShots } from './data'
import Explorer from './Explorer'
import { reviewModel } from './reel/review-model'
import styles from './explorer.module.css'

export const metadata = { title: 'Shot Explorer · Padel Labs' }
export const dynamic = 'force-dynamic'
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ match?: string; player?: string }>
}) {
  const user = (await scoutingSession())?.user
  if (!user?.id || !canViewReports(user)) redirect('/not-authorized')
  const { match, player } = await searchParams
  const result = await (async () => {
    const all = await library()
    const entries = player ? all.filter((m) => m.players.some((p) => p.id === player)) : all
    const current = match ? entries.find((m) => m.id === match) : entries[0]
    const data = current && (await loadShots(current))
    return { entries, current, data }
  })().catch(() => null)
  let content
  if (!result) {
    content = (
      <section className={styles.empty} role="alert">
        <h1>Shot Explorer</h1>
        <p>We couldn’t load the scouting report. Please try again.</p>
        <Link className="ui-btn" href="/scouting?view=all">
          Back to matches
        </Link>
      </section>
    )
  } else {
    const { entries, current, data } = result
    if (current && data?.points.length) {
      content = (
        <Explorer
          key={[current.video, current.revision, player].join(':')}
          canReview={!!reviewModel(user)}
          current={current}
          entries={entries}
          initialPlayer={player ?? ''}
          {...data}
        />
      )
    } else {
      content = (
        <section className={styles.empty}>
          <h1>Shot Explorer</h1>
          <p>
            {player
              ? 'This player has no indexed match video yet.'
              : 'No timed shots are available for this match and video.'}
          </p>
          {(player || match) && (
            <Link className="ui-btn" data-variant="primary" href="/scouting/shot-explorer">
              Browse available matches
            </Link>
          )}
        </section>
      )
    }
  }
  return <div className={styles.root}>{content}</div>
}
