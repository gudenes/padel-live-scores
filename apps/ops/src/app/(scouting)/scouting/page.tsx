import { activeEditionIds } from '@/lib/scouting/approved-match-details'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import MethodologyGuide from '@/components/scouting/MethodologyGuide'
import { ScoutingBackLink } from '@/components/scouting/ScoutingNavigation'
import { scoutingSession } from '@/lib/scouting/request-session'
import { canViewReports } from '@/lib/scouting-permissions'
import { pgPool } from '@/lib/db'
import { catalogFilters, catalogUrl, loadMatchCatalog } from '@/lib/scouting/match-catalog'
import MatchAssistant from './MatchAssistant'
import MatchControls from './MatchControls'
import { matchOptions } from './match-options'
import MatchTile from './MatchTile'
import MatchPages from './MatchPages'
import RecentMatches from './RecentMatches'
import css from './matches.module.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Matches · Padel Labs' }
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = (await scoutingSession())?.user
  if (!canViewReports(user)) redirect('/login')
  const params = await searchParams
  if (!Object.keys(params).length) redirect('/scouting?view=all')
  const filters = catalogFilters(params)
  const { page, watchlist, watched, tournament, tournamentLabel } = filters
  const [catalog, options] = await Promise.all([
    loadMatchCatalog(pgPool(), filters, user ?? {}, true, activeEditionIds).catch(() => null),
    matchOptions(pgPool(), filters).catch(() => null),
  ])
  // A bookmarked page can disappear after matches are corrected or removed.
  if (page > 1 && catalog && !catalog.rows.length) redirect(catalogUrl(filters, { page: 1 }))
  const players = options?.players ?? []
  const href = catalogUrl(filters)
  const emptyWatch = watchlist && !watched
  return (
    <main className={css.page}>
      <MatchAssistant filters={filters}>
        {(tournament || tournamentLabel) && <ScoutingBackLink />}
        <header className={css.heading}>
          <h1>Matches</h1>
          <div className={css.actions}>
            <details className={css.tools}>
              <summary className="ui-btn" data-variant="ghost">
                More ⌄
              </summary>
              <div>
                <Link href="/scouting/projects">Projects</Link>
                <Link href="/scouting/ultra">Ultra 1.4</Link>
                <Link href="/scouting/academy">Scout Academy</Link>
                <Link href="/scouting/shot-explorer">Shot Explorer</Link>
                <Link href="/scouting/players?view=pairs">Explore pairs</Link>
                <Link href="/scouting/players?filter=watch">Followed players</Link>
                <RecentMatches userId={user?.id ?? ''} />
              </div>
            </details>
            <MethodologyGuide />
          </div>
        </header>
        <MatchControls
          filters={filters}
          players={players}
          events={options?.events ?? []}
          userId={user?.id ?? ''}
        />
        {!options && <p role="status">Player and tournament shortcuts are temporarily unavailable.</p>}
        {catalog && <MatchPages filters={filters} total={catalog.total} />}
        {!catalog ? (
          <p className={css.empty} role="alert">
            Could not load matches. Please retry.
          </p>
        ) : !catalog.rows.length ? (
          <section className={css.empty}>
            <h2>{emptyWatch ? 'Build your watchlist' : 'No matches found'}</h2>
            <p>
              {emptyWatch
                ? 'Follow players from their profiles to see their matches here.'
                : 'Try another search or clear the filters.'}
            </p>
            {emptyWatch && (
              <Link className="ui-btn" data-variant="primary" href="/scouting/players">
                Find players to follow
              </Link>
            )}
            <Link
              className="ui-btn"
              data-variant={emptyWatch ? 'default' : 'primary'}
              href="/scouting?view=all"
            >
              {emptyWatch ? 'Explore all matches' : 'Clear all filters'}
            </Link>
          </section>
        ) : (
          <section key={href} data-match-grid="" aria-label="Match results" className={css.grid}>
            {catalog.rows.map((r, i) => (
              <MatchTile key={r.kind + r.match_id} row={r} user={user} index={i} returnTo={href} />
            ))}
          </section>
        )}
        {catalog && (catalog.hasNext || page > 1) && (
          <MatchPages filters={filters} total={catalog.total} bottom />
        )}
      </MatchAssistant>
    </main>
  )
}
