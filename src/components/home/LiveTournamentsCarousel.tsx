'use client'

import { CUPRA_2027, tournamentArtwork } from '@/lib/fip-artwork'
import TournamentCoverImage from '@/components/TournamentCoverImage'
import { isLeagueLevel } from '@/lib/league-levels'
import { useFormatter, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import {
  CHUNKY,
  GREEN,
  SectionTitle,
  Tournament,
  FlagImg,
  countryName,
  levelLabel,
} from '@/components/home/shared'
import { getTierGradient, getTierPill } from '@/lib/tournament-tier-style'
import { calendarLink } from '@/lib/upcoming-season'
import { hasStarted, daysUntilStart } from '@/lib/live-tournaments-carousel'
import PressButton, { PRESS_PRESETS } from '@/components/PressButton'

/**
 * One pair of champion players from a winner_pair=1 or =2 finals row.
 * Names + countries fall back to the thin-match raw columns when the
 * joined players row is missing (same policy as MatchCard).
 */
export interface ChampionPair {
  player1Name: string
  player1Country: string | null
  player2Name: string
  player2Country: string | null
}

/**
 * Champion data attached to a tournament when one or both finals
 * finished in the carousel's back-window (currently 48h). When only
 * one gender's final is done the other side stays undefined and the
 * card renders "Final M: TBD" / "Final W: TBD" in muted style.
 */
export interface TournamentChampions {
  men?: ChampionPair
  women?: ChampionPair
  /** Latest finished_at across this tournament's finals — drives "Coronado hace Xh". */
  crownedAt: string
}

export interface TournamentWithMatchInfo extends Tournament {
  matchesToday: number
  champions?: TournamentChampions
  /** Present when this card represents an operator-curated managed event.
   *  Drives the link target (/events/[slug]) and the badge pill. */
  managedEvent?: { slug: string; badgeLabel: string }
}

const GOLD = '#F5C842'

interface Props {
  liveToday: TournamentWithMatchInfo[]
}

function TournamentCarouselCard({
  tournament,
}: {
  tournament: TournamentWithMatchInfo
}) {
  const t = useTranslations('home.liveTournaments')
  const tList = useTranslations('home.tournamentList')
  const format = useFormatter()

  const level = tournament.level ?? ''
  const tierGradient = getTierGradient(level)
  const pillStyle = getTierPill(level)
  const tierLabel = level ? levelLabel(level) : ''

  const cover = tournamentArtwork(tournament)
  const cupra = cover === CUPRA_2027
  const city = tournament.location ?? countryName(tournament.country)

  // Treatment decision: a tournament is "crowned" the moment both M+W
  // finals are decided, regardless of whether the finals were scheduled
  // today. matchesToday is for the LIVE chip on still-in-progress
  // tournaments — once the trophies are awarded the celebratory
  // treatment wins. Half-crowned (only one gender's final done) keeps
  // the LIVE treatment because there's still a match to play.
  const isCrowned = !!(tournament.champions?.men && tournament.champions?.women)
  const started = hasStarted(tournament.starts_at)
  const isUpcoming = !isCrowned && !started

  const statusLine = isCrowned
    ? format.relativeTime(new Date(tournament.champions!.crownedAt))
    : tournament.matchesToday > 0
      ? t('matchesTodayCount', { count: tournament.matchesToday })
      : isUpcoming
        ? (() => {
            const days = daysUntilStart(tournament.starts_at)
            if (days <= 0) return t('startsToday')
            if (days === 1) return t('startsTomorrow')
            return t('startsInDays', { count: days })
          })()
        : tournament.managedEvent
          // Managed events have no per-day match feed; an ongoing one would
          // otherwise fall through to "Rest day", which reads wrong. The
          // badge pill already conveys it's a curated event.
          ? ''
          : t('restDay')

  const ariaLabel = [tournament.name, tierLabel, statusLine].filter(Boolean).join(', ')

  return (
    <Link
      href={tournament.managedEvent ? `/events/${tournament.managedEvent.slug}` : isUpcoming ? `/tournaments/${tournament.id}` : `/tournaments/${tournament.id}?tab=matches&intent=matches`}
      aria-label={ariaLabel}
      style={{ textDecoration: 'none', color: '#fff' }}
    >
      <div
        style={{
          position: 'relative',
          width: 196,
          height: 264,
          background: tierGradient,
          clipPath: CHUNKY.card,
          overflow: 'hidden',
        }}
      >
        {/* Cover image — desaturated for the crowned treatment so the
            gold accent + champion names pop without competing with the
            tournament artwork. Filter is the only diff vs. live cards. */}
        <div style={{
          position: 'absolute',
          // On the 196px card the Cupra wordmark occupies y=131–177.
          // Frame it between the tier chips and the flag above the title.
          inset: cupra ? '-94px 0 94px' : 0,
          filter: isCrowned ? 'saturate(0.55) brightness(0.85)' : 'none',
        }}>
          <TournamentCoverImage
            src={cover}
            alt=""
            variant="tile-portrait"
            focal={isLeagueLevel(level) ? 'center' : 'top'}
            sizes="196px"
          />
        </div>

        {/* Bottom gradient overlay for legibility — extra dark on
            crowned so 4-line champion block has solid contrast. */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: cupra
              ? 'linear-gradient(180deg, transparent 27%, #101527 49%, #08090C 62%)'
              : isCrowned
                ? 'linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.92) 60%, rgba(0,0,0,0.98) 100%)'
                : 'linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.85) 70%, rgba(0,0,0,0.95) 100%)',
            pointerEvents: 'none',
          }}
        />

        {/* Top-left chip */}
        {tournament.managedEvent ? (
          <div
            style={{
              position: 'absolute', top: 9, left: 9, background: '#F5A623', color: '#0A0A0A',
              fontSize: 8, fontWeight: 900, padding: '3px 7px', letterSpacing: 0.8, clipPath: CHUNKY.badge, zIndex: 2,
              textTransform: 'uppercase',
            }}
          >
            {tournament.managedEvent.badgeLabel}
          </div>
        ) : isCrowned ? (
          <div
            style={{
              position: 'absolute',
              top: 9,
              left: 9,
              background: GOLD,
              color: '#0A0A0A',
              fontSize: 8,
              fontWeight: 900,
              padding: '3px 7px',
              letterSpacing: 0.8,
              clipPath: CHUNKY.badge,
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <span aria-hidden style={{ fontSize: 9 }}>★</span>
            {t('crowned')}
          </div>
        ) : tournament.matchesToday > 0 ? (
          <div
            style={{
              position: 'absolute',
              top: 9,
              left: 9,
              background: '#FF4655',
              color: '#fff',
              fontSize: 8,
              fontWeight: 900,
              padding: '3px 7px',
              letterSpacing: 0.8,
              clipPath: CHUNKY.badge,
              zIndex: 2,
            }}
          >
            LIVE
          </div>
        ) : isUpcoming ? (
          <div
            style={{
              position: 'absolute',
              top: 9,
              left: 9,
              background: '#fff',
              color: '#0F172A',
              fontSize: 8,
              fontWeight: 900,
              padding: '3px 7px',
              letterSpacing: 0.8,
              clipPath: CHUNKY.badge,
              zIndex: 2,
            }}
          >
            {t('upcomingChip')}
          </div>
        ) : null}

        {/* Level pill */}
        {!tournament.managedEvent && tierLabel && (
          <div
            style={{
              position: 'absolute',
              top: 9,
              right: 9,
              background: pillStyle.background,
              color: pillStyle.color,
              fontSize: 9,
              fontWeight: 900,
              padding: '4px 8px',
              letterSpacing: 0.5,
              clipPath: CHUNKY.badge,
              zIndex: 2,
              textTransform: 'uppercase',
            }}
          >
            {tierLabel}
          </div>
        )}

        {/* Meta block */}
        <div
          style={{
            position: 'absolute',
            left: 10,
            right: 10,
            bottom: 10,
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {tournament.country && (
            <div>
              <FlagImg country={tournament.country} size={16} />
            </div>
          )}
          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.15 }}>
            {tournament.name}
          </div>
          {city && (
            <div style={{ fontSize: 10.5, color: '#9CA3AF' }}>{city}</div>
          )}
          <div style={{
            fontSize: 10,
            // Gold tints the relative time on crowned cards; green
            // tints the matches-today count on live cards. Same slot,
            // semantic colour.
            color: isCrowned ? GOLD : GREEN,
            fontWeight: 700,
            marginTop: 2,
            textTransform: isCrowned ? 'capitalize' : 'none',
          }}>
            {isUpcoming && <div style={{ color: '#fff', marginBottom: 3 }}>
              {format.dateTime(new Date(tournament.starts_at), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
            </div>}
            {statusLine}
          </div>
          <PressButton
            as="div"
            {...PRESS_PRESETS.chunkyTilted}
            style={{
              marginTop: 6,
              height: 30,
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: 0.4,
              textTransform: 'uppercase',
            }}
          >
            {isCrowned ? t('viewRecap') : isUpcoming ? tList('viewEvent') : t('viewMatches')}
          </PressButton>
        </div>
      </div>
    </Link>
  )
}

export default function LiveTournamentsCarousel({ liveToday }: Props) {
  const t = useTranslations('home.liveTournaments')
  const tHome = useTranslations('home')

  if (liveToday.length === 0) return null
  const next = liveToday.find(item => !item.managedEvent && !hasStarted(item.starts_at))
  const preview = next && liveToday.every(item => !hasStarted(item.starts_at)) ? next : undefined

  return (
    <section aria-label={t('title')}>
      <SectionTitle action={tHome('fullEvents')} href={calendarLink(preview)}>
        {t('title')}{preview && ` · ${preview.starts_at.slice(0, 4)}`}
      </SectionTitle>

      <div
        style={{
          display: 'flex',
          gap: 12,
          padding: '0 16px 8px',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          WebkitOverflowScrolling: 'touch',
          msOverflowStyle: 'none',
          scrollbarWidth: 'none',
        }}
      >
        {liveToday.map(tournament => (
          <div
            key={tournament.id}
            style={{ scrollSnapAlign: 'start', flexShrink: 0, width: 196 }}
          >
            <TournamentCarouselCard tournament={tournament} />
          </div>
        ))}
      </div>
    </section>
  )
}
