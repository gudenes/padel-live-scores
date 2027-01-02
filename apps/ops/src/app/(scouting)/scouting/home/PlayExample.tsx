import { useUsage } from '@/components/analytics/AdminAnalytics'
import { Avatar } from '@/components/scouting/ProfileAvatar'
import Link from 'next/link'
import type { MetricKey } from '@/lib/scouting/intelligence/player-metrics'
import type { Person } from '@/lib/scouting/intelligence/model'
import type { Play } from './plays'
import css from './home.module.css'

type Props = { play: Play; metric: MetricKey; portraits: Record<string, Person> }
export function PlayExample({ play, metric, portraits }: Props) {
  const usage = useUsage()
  const { point } = play
  const label = [play.tournament, play.round].filter(Boolean).join(' · ')
  const url = '/scouting/' + play.match + '/report' + (point ? '?point=' + encodeURIComponent(point.id) : '')
  return (
    <section className={css.playExample} aria-label={point ? 'Play example' : 'Match example'}>
      <div className={css.playHeader}>
        <span>{point ? 'Point ' + point.number : 'Match example'}</span>
        <b>{label}</b>
        <Link
          href={url}
          onClick={() => usage?.('home', point ? 'point_opened' : 'match_opened')}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="ui-btn"
          data-variant="ghost"
          data-size="sm"
        >
          {point ? 'Open point' : 'Open match'} ↗
        </Link>
      </div>
      {point ? (
        <PointExample point={point} metric={metric} play={play} portraits={portraits} />
      ) : (
        <MatchExample play={play} portraits={portraits} />
      )}
    </section>
  )
}

type Point = NonNullable<Play['point']>
const badges: Partial<Record<MetricKey, string>> = {
  sequenceAssists: '+1 sequence',
  sequencePer100: '+1 sequence',
  setupAssists: '+1 setup',
  setupPer100: '+1 setup',
  setupShare: '+1 setup',
  M01: '+1 finish',
  M02: '+1 finish',
  M03: '+1 finish',
  M04: '+1 finish',
  M05: '+1 finish',
  M09: '+1 finish',
  M43: '+1 finish',
  M45: '+1 clutch finish',
  M07: '+1 drawn',
  created: '+1 drawn',
  createdRate: '+1 drawn',
  M13: '+1 win',
  M15: '+1 win',
  M16: '+1 pair winner',
  M44: '+1 clutch win',
  M47: '+1 win',
  M49: '+1 serve win',
  M53: '+1 finish',
  M54: '+1 finish',
  smashPoints: '+1 smash point',
  smashCreated: '+1 drawn',
  saved: '+1 save',
  breaks: '+1 break',
  faced: '+1 faced',
  chances: '+1 chance',
  stars: '+1 star point',
  golden: '+1 golden point',
  deciders: '+1 decider',
  recovered: '+1 rival recovery',
  recoveredRate: '+1 rival recovery',
  smashRecovery: '+1 recovery',
  recovery: '+1 recovery',
  recoveryRate: '+1 recovery',
  assistMatches: 'Eligible rally',
  points: '+1 point',
  rallies: '+1 rally',
  pointRate: '+1 point played',
}
function illustrate(metric: MetricKey, point: Point, slot: number) {
  const { steps, ending } = point
  const last = steps.length - 1
  const indexes = steps.map((_, i) => i)
  let first = Math.max(0, last - 1)
  let role = ''
  let badge = badges[metric] ?? (ending === 'Winner' ? '+1 winner' : '+1 error')
  let reply = false
  if (['setupAssists', 'setupPer100', 'setupShare', 'sequenceAssists', 'sequencePer100'].includes(metric)) {
    first = last - 2
    reply = true
    role = metric.startsWith('setup') ? 'Credited setup' : 'Partner’s prior shot'
  } else if (
    [
      'M12',
      'M13',
      'M15',
      'M16',
      'M17',
      'M49',
      'points',
      'rallies',
      'assistMatches',
      'pointRate',
      'breaks',
      'saved',
      'faced',
      'chances',
      'M44',
      'M47',
      'stars',
      'golden',
      'deciders',
    ].includes(metric)
  ) {
    first = 0
    role = 'Opening shot'
    if (metric === 'M12' || metric === 'M17') badge = steps.length + ' shots'
  } else if (metric === 'M19') {
    first = indexes.find((i) => steps[i].slot === slot) ?? first
    role = 'Own shot'
    const hits = steps.filter((h) => h.slot === slot).length
    badge = hits + ' own ' + (hits === 1 ? 'shot' : 'shots')
  } else if (['smashes', 'smashRate', 'smashRecovery', 'recovered', 'recoveredRate'].includes(metric)) {
    const attempt = metric === 'smashes' || metric === 'smashRate'
    const smash = indexes.filter(
      (i) =>
        steps[i].shot === 'Smash' &&
        (metric === 'smashRecovery' ? steps[i].slot >> 1 !== slot >> 1 : steps[i].slot === slot),
    )
    const hit = attempt ? smash[0] : smash.at(-1)
    if (hit != null && hit < last) {
      first = hit
      role = 'Smash attempt'
    }
    if (attempt) badge = smash.length + ' ' + (smash.length === 1 ? 'attempt' : 'attempts')
  }
  const selected = first === last ? [last] : reply ? [first, last - 1, last] : [first, last]
  return {
    badge,
    shots: selected.map((index) => {
      const player = steps[index].slot
      const label =
        index === last
          ? ending
          : reply && index === last - 1
            ? 'Opponent reply'
            : role || (ending === 'Forced error' ? 'Forces the error' : 'Previous shot')
      return { index, player, label, shot: steps[index].shot }
    }),
  }
}

function PointExample({ play, point, portraits, metric }: Props & { point: Point }) {
  const usage = useUsage()
  const { shots, badge } = illustrate(metric, point, play.slot)
  return (
    <>
      <div
        className={css.finishScene}
        role="group"
        aria-label="Decisive shots"
        data-three={shots.length === 3}
      >
        {shots.map(({ index, player, label, shot }, i) => {
          const person = portraits[play.players[player]]
          return (
            <div key={index} data-scorer={player >> 1 === play.slot >> 1}>
              {i > 0 && <em aria-hidden>{index - shots[i - 1].index > 1 ? '⋯' : '→'}</em>}
              {person && <Avatar p={person} />}
              <div>
                <small>
                  {point.finalOnly ? 'Final shot' : 'Shot ' + (index + 1)} · {play.names[player]}
                </small>
                <b>{shot}</b>
                <span>{label}</span>
              </div>
            </div>
          )
        })}
      </div>
      <div className={css.finishCredit}>
        <b>{badge}</b>
        <span>{play.note}</span>
      </div>
      {!point.finalOnly && (
        <details
          className={css.allShots}
          onToggle={(e) => {
            if (e.currentTarget.open) usage?.('home', 'rally_expanded')
          }}
        >
          <summary>{point.steps.length === 1 ? 'Only shot' : 'All ' + point.steps.length + ' shots'}</summary>
          <ol>
            {point.steps.map((step, index) => (
              <li key={index}>
                <b>{play.names[step.slot]}</b> · {step.shot}
                {index === point.steps.length - 1 ? ' · ' + point.ending : ''}
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  )
}

function MatchExample({ play, portraits }: Pick<Props, 'play' | 'portraits'>) {
  const { measurement } = play
  const sets = play.score
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((set) => set.split('–').map(Number))
    .filter((pair) => pair.length === 2 && pair.every(Number.isFinite))
  return (
    <>
      <div className={css.matchExample} role="group" aria-label="Match score">
        {[0, 1].map((team) => {
          const start = team * 2
          const won = play.winner === (team === 0 ? 'a' : 'b')
          return (
            <div key={team} data-selected={play.slot >> 1 === team}>
              <div aria-hidden>
                {play.players
                  .slice(start, start + 2)
                  .map((id) => portraits[id] && <Avatar key={id} p={portraits[id]} />)}
              </div>
              <b>
                {play.names.slice(start, start + 2).join(' / ')}
                {won && <span aria-label="Won the match"> ✓</span>}
              </b>
              {sets.map((scores, i) => (
                <strong key={i} data-won={scores[team] > scores[1 - team]}>
                  {scores[team]}
                </strong>
              ))}
            </div>
          )
        })}
      </div>
      {measurement ? (
        <div className={css.measured}>
          <div>
            <b>{play.names[play.slot]} · Match sample</b>
            <span>{measurement.calc}</span>
          </div>
          <strong>{measurement.value}</strong>
          <small>{measurement.coverage || play.note}</small>
        </div>
      ) : (
        <p>{play.note}</p>
      )}
    </>
  )
}
