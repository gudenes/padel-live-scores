import Link from 'next/link'
import { MatchLineup } from './MatchOpening'
import MatchFlip from './MatchFlip'
import { matchBreakdown, type Comparison, type GameResult } from './match-breakdown'
import { libraryDuration } from '@/lib/scouting/match-duration'
import { playerProfileHref, tournamentMatchesHref } from '@/lib/scouting/navigation'
import { librarySummary } from '@/lib/scouting/library-summary'
import { canScout, type StaffUser } from '@/lib/scouting-permissions'
import type { UltraVersion } from '@/lib/scouting/scout-version'
import type { MatchCardRow } from './MatchCard'
import type { CompactScoutingSummary } from './CompactMatchCard'
import NavigationProgress from './NavigationProgress'
import MatchPortrait from './MatchPortrait'
import TournamentFlag, { countryName, tournamentTitle } from './TournamentFlag'
import css from './matches.module.css'

type TileRow = Omit<MatchCardRow, 'players'> & {
  players: (MatchCardRow['players'][number] & { display_name?: string | null })[]
  tournament_country?: string | null
  game_results?: GameResult[] | null
  winner_pair?: number | null
  cardSummary?: CompactScoutingSummary
  ultraVersion?: UltraVersion
  player_ids?: (string | null)[]
}
const rounds: Record<string, string> = {
  final: 'Final',
  finals: 'Final',
  final3rdplace: '3rd place',
  semifinals: 'Semifinal',
  semifinal: 'Semifinal',
  quarterfinals: 'Quarterfinal',
  quarterfinal: 'Quarterfinal',
  roundof16: 'Round of 16',
  roundof32: 'Round of 32',
  roundof64: 'Round of 64',
}

export default function MatchTile({
  row: r,
  user,
  index,
  returnTo,
}: {
  row: TileRow
  user?: StaffUser | null
  index: number
  returnTo: string
}) {
  const official = (r.official_sets ?? []).filter((s) => Number.isInteger(s.a) && Number.isInteger(s.b))
  const summary =
    r.cardSummary !== undefined
      ? r.cardSummary
      : r.has_scouting
        ? librarySummary(r, r.source, official)
        : null
  // The saved session can use the reverse team order to the official score.
  const first = r.players[0]?.id
  const swapped = !!first && r.player_ids?.slice(2, 4).includes(first)
  const sets = official.length
    ? swapped
      ? official.map(({ a, b }) => ({ a: b, b: a }))
      : official
    : (summary?.sets ?? [])
  const finished = r.match_status === 'finished' || r.phase === 'finished' || summary?.completed
  const lead = sets.reduce((n, s) => n + Math.sign(s.a - s.b), 0)
  const winner = r.winner_pair
    ? swapped
      ? 3 - r.winner_pair
      : r.winner_pair
    : finished && lead
      ? lead > 0
        ? 1
        : 2
      : 0
  const href =
    '/scouting/' +
    (r.kind === 'private' ? 'manual/' : '') +
    r.match_id +
    '/report?returnTo=' +
    encodeURIComponent(returnTo)
  const tournament = tournamentMatchesHref(r.tournament_id, r.kind === 'private' ? r.tournament_name : null)
  const date = r.match_date ? new Date(r.match_date) : null
  const dateText = date?.toLocaleDateString('en-GB', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'short',
    year: date?.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric',
  })
  const time = date?.toLocaleTimeString('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
  })
  const host = countryName(r.tournament_country)
  const title = tournamentTitle(r.tournament_name)
  const category = r.category === 'women' ? 'Women' : r.category === 'men' ? 'Men' : r.category
  const round =
    rounds[r.round?.toLowerCase().replace(/[ _-]/g, '') ?? ''] ||
    r.round ||
    (r.kind === 'private' ? 'Private match' : 'Match')
  const state = (
    { live: 'Live', scheduled: time || 'Scheduled', walkover: 'Walkover', retired: 'Retired' } as Record<
      string,
      string
    >
  )[r.match_status ?? '']
  const label = !summary
    ? 'Not scouted'
    : summary.failed
      ? 'Needs review'
      : summary.completed
        ? 'Scouted'
        : 'In progress'
  const version = summary?.completed && !summary.failed ? r.ultraVersion : undefined
  const id = (p: TileRow['players'][number]) => (r.kind === 'private' ? p.existingPlayerId : p.id)
  const stats = matchBreakdown(sets, official.length ? r.game_results : null, !!swapped, !!finished)
  const duration = libraryDuration(r.duration)
  const match = {
    id: r.match_id,
    tournament: title,
    round,
    people: r.players.slice(0, 4).map((p) => ({
      name: p.display_name || p.name || 'Player TBC',
      photo: r.avatars?.[p.id] || p.avatar_url || p.photo_url,
    })),
  }
  const preview = (
    <>
      <div className={css.statsHeading}>
        <strong>{stats.length ? 'Match stats' : 'Match preview'}</strong>
        {duration && <span>{duration}</span>}
      </div>
      <MatchLineup match={match} />
      {stats.length ? (
        <MatchStats stats={stats} />
      ) : (
        <div className={css.noScore}>
          <strong>{title}</strong>
          <span>{[round, dateText, state].filter(Boolean).join(' · ')}</span>
          <span>
            {r.match_status === 'scheduled' ? 'Stats available after play begins' : 'No score recorded'}
          </span>
        </div>
      )}
      <Link
        className={'ui-btn ' + css.details}
        data-open-match=""
        data-variant="primary"
        prefetch={false}
        href={href}
      >
        Open match details <span aria-hidden="true">↗</span>
        <NavigationProgress />
      </Link>
    </>
  )
  return (
    <MatchFlip
      match={match}
      category={r.category}
      delay={Math.min(index, 8) * 28}
      stats={preview}
      hasScore={!!stats.length}
      statusLabel={version ? label + ' · LabVision Ultra ' + version : label}
      status={
        <span className={css.scouted} data-done={summary?.completed}>
          {summary?.completed && (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="8" fill="currentColor" stroke="none" />
              <path
                d="m4.5 8 2.4 2.4 4.7-5"
                fill="none"
                stroke="var(--surface)"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          {label}
          {version && <span className={css.version} title={'LabVision Ultra ' + version}>v{version}</span>}
        </span>
      }
      footer={
        <>
          {canScout(user) && r.kind === 'match' && (!r.has_scouting || r.source === 'video') && (
            <Link
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              href={href + '&tab=live'}
              prefetch={false}
            >
              Scout
            </Link>
          )}
          <Link
            className={css.report}
            data-open-match=""
            href={href}
            prefetch={false}
            aria-label={'View match ' + r.players.map((p) => p.name).join(' / ')}
          >
            {r.has_scouting ? 'Open report' : 'View match'} <span aria-hidden="true">↗</span>
            <NavigationProgress />
          </Link>
        </>
      }
    >
      <header>
        <div className={css.topLine}>
          <TournamentFlag country={r.tournament_country} />
          {tournament ? (
            <Link href={tournament} prefetch={false} title={r.tournament_name}>
              {title}
            </Link>
          ) : (
            <span>{title}</span>
          )}
          {category && <span className={css.gender}>{category}</span>}
        </div>
        <div className={css.round}>
          <h2 title={round}>{round}</h2>
          {host && (
            <span className={css.host} title={host}>
              {host}
            </span>
          )}
          <div className={css.when}>
            {state && <span data-live={r.match_status === 'live'}>{state}</span>}
            <time title={dateText ? dateText + ' · ' + time + ' Madrid' : undefined}>{dateText}</time>
          </div>
        </div>
      </header>
      {[0, 1].map((t) => {
        const pair = r.players.slice(t * 2, t * 2 + 2)
        const team = pair.length === 2 ? playerProfileHref(pair.map(id)) : null
        const title = pair.map((p) => p.name).join(' / ')
        const faces = pair.map((p, i) => (
          <MatchPortrait
            key={i}
            name={p.name || '?'}
            photo={r.avatars?.[p.id] || p.avatar_url || p.photo_url}
            country={p.country}
            category={r.category}
          />
        ))
        return (
          <div key={t} className={css.team} data-winner={winner === t + 1}>
            {team ? (
              <Link
                className={css.faces}
                prefetch={false}
                href={team}
                aria-label={'View pair ' + title}
                title={title}
              >
                {faces}
              </Link>
            ) : (
              <span className={css.faces}>{faces}</span>
            )}
            <div className={css.names}>
              {pair.map((p, i) => {
                const profile = playerProfileHref([id(p)])
                const name = p.display_name || p.name || 'Player TBC'
                return profile ? (
                  <Link key={i} prefetch={false} href={profile} title={p.name} data-long={name.length > 16}>
                    {name}
                  </Link>
                ) : (
                  <span key={i} title={name} data-long={name.length > 16}>
                    {name}
                  </span>
                )
              })}
            </div>
            <div className={css.score}>
              {sets.length
                ? sets.map((set, i) => (
                    <span
                      key={i}
                      data-won={t ? set.b > set.a : set.a > set.b}
                      aria-label={'Set ' + (i + 1) + ' · ' + (t ? set.b : set.a)}
                    >
                      {t ? set.b : set.a}
                    </span>
                  ))
                : '—'}
            </div>
          </div>
        )
      })}
    </MatchFlip>
  )
}

function MatchStats({ stats }: { stats: Comparison[] }) {
  return (
    <div className={css.statsList}>
      {stats.map(({ label, left, right }) => (
        <div className={css.stat} key={label}>
          <strong>{left}</strong>
          <span>{label}</span>
          <strong>{right}</strong>
          <div className={css.bar} aria-hidden="true">
            {left + right > 0 && (
              <>
                <i style={{ flex: left }} />
                <i style={{ flex: right }} />
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
