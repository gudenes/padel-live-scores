'use client'
import { useState, type CSSProperties } from 'react'
import { gapBounds, type RallySummary } from '@/lib/scouting/rally-summary'
import { shots } from '@/lib/scouting/shots'
import { Clock, PressureGauge } from './Icons'
import css from './rally-shots.module.css'

type Player = { id: string; shortName: string; name: string; avatar?: string }
const n = (x: number) => x.toLocaleString('en-US')
function time(seconds: number) {
  const t = Math.round(seconds)
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
}
const bands = ['1–4', '5–9', '10–14', '15–19', '20+']
const shareOf = (count: number, total: number) => (!total ? '—' : ((count / total) * 100).toFixed(1) + '%')

// Keep the readout in the chart so inspecting small columns never hides nearby values.
type Bar = {
  label: string
  value: number | null
  display: string
  secondary?: string
  detail: string
}
function Distribution({ title, legend, bars }: { title: string; legend: string; bars: Bar[] }) {
  const [active, setActive] = useState<number | null>(null)
  const peak = Math.max(...bars.map((b) => b.value ?? 0))
  const selected = active === null ? null : bars[active]
  return (
    <div className={css.plot}>
      <div className={css.columns} role="list" aria-label={title} onPointerLeave={() => setActive(null)}>
        {bars.map(({ label, value, display, secondary, detail }, i) => (
          <div
            role="listitem"
            key={label}
            tabIndex={0}
            className={css.column}
            aria-label={detail}
            data-active={active === i}
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setActive(null)
            }}
            style={{ '--ratio': peak && value ? value / peak : 0, '--i': i } as CSSProperties}
          >
            <div className={css.histogram}>
              <b>{display}</b>
              <div aria-hidden className={css.bar} />
            </div>
            <span>{label}</span>
            {secondary && <small>{secondary}</small>}
          </div>
        ))}
      </div>
      <div className={css.legend} data-active={!!selected} aria-hidden>
        <span key={active ?? 'idle'}>{selected?.detail ?? legend}</span>
      </div>
    </div>
  )
}

const intervals = gapBounds
  .map((limit, i) => (i === 0 ? '< ' + limit : gapBounds[i - 1] + '–' + limit))
  .concat(gapBounds[gapBounds.length - 1] + '+')
const seconds = (x: number | null) => (x === null ? '—' : x.toFixed(2) + ' s')
function PairWins({ summary, players, player }: { summary: RallySummary; players: Player[]; player: number }) {
  const names = [0, 2].map((i) => players.slice(i, i + 2).map((p) => p.shortName).join(' / '))
  const selected = Math.floor(player / 2)
  return (
    <section className={css.wins} aria-label="Pair win rate by rally length">
      <div className={css.head}>
        <h2>Pair win rate by rally length</h2>
        <div className={css.pairs}>
          {names.map((name, i) => (
            <span key={i} data-selected={selected === i}>{name}</span>
          ))}
        </div>
      </div>
      <div className={css.winBands}>
        {summary.rallyWins.map(({ total, tenths, pairs }, i) => (
          <div className={css.winBand} key={bands[i]} role="group" aria-label={bands[i] + ' shots'}>
            <div className={css.bandTitle}>
              <b>{bands[i]} shots</b>
              <small>{n(total)} {total === 1 ? 'rally' : 'rallies'} · {(tenths / 10).toFixed(1)}%</small>
            </div>
            <div className={css.result}>
              {pairs.map(({ won, winRate }, side) => (
                <div key={side} data-selected={selected === side}>
                  <span className={css.srOnly}>{names[side]} </span>
                  <b>{winRate === null ? '—' : winRate.toFixed(1) + '%'}</b>
                  <small>{total ? n(won) + ' won' : 'No rallies'}</small>
                </div>
              ))}
              <div className={css.split} aria-hidden="true">
                {total > 0 && <span style={{ width: pairs[0].winRate + '%' }} />}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function ContactTimes({ gaps, playerName, pair }: {
  gaps: RallySummary['gaps']
  playerName?: string
  pair?: RallySummary['pairIntervals'][number]
}) {
  const [byLength, setByLength] = useState(false)
  const bars = byLength
    ? gaps.lengths.map(({ count, mean }, i) => ({
        label: bands[i],
        value: mean,
        display: seconds(mean),
        secondary: n(count),
        detail:
          bands[i] +
          ' shots · ' +
          (count
            ? seconds(mean) + ' average · ' + n(count) + (count === 1 ? ' interval' : ' intervals')
            : 'No intervals'),
      }))
    : gaps.bins.map((count, i) => ({
        label: intervals[i],
        value: count,
        display: n(count),
        secondary: shareOf(count, gaps.count),
        detail:
          intervals[i] +
          ' s · ' +
          n(count) +
          ' of ' +
          n(gaps.count) +
          ' intervals · ' +
          shareOf(count, gaps.count),
      }))
  return (
    <section tabIndex={-1} data-breakdown="timing" className={css.timing} aria-label="Time between contacts">
      <div className={css.head}>
        <h2>Time between contacts</h2>
        <div role="group" aria-label="Contact time breakdown" className={css.switch}>
          {['Time intervals', 'Rally length'].map((title, i) => (
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              key={title}
              aria-pressed={byLength === !!i}
              data-variant={byLength === !!i ? 'primary' : 'ghost'}
              onClick={() => setByLength(!!i)}
            >
              {title}
            </button>
          ))}
        </div>
      </div>
      <div className={css.explain}>
        {playerName
          ? 'From the opponent’s contact to ' + playerName + '’s next shot. The pair average includes both partners.'
          : 'From one contact to the next in the same rally. Select a player to see only the shots they received.'}
      </div>
      {gaps.count === 0 ? (
        <p className="muted">No consecutive contacts for this selection.</p>
      ) : (
        <div className={css.timingGrid}>
          <div className={css.stats} aria-live="polite">
            <span>
              <Clock size={16} /> Average interval
            </span>
            <strong>{seconds(gaps.mean)}</strong>
            <div>
              Median <b>{seconds(gaps.median)}</b>
            </div>
            {pair && (
              <div className={css.pairMean}>
                Pair average <b>{seconds(pair.mean)}</b> · {n(pair.count)} intervals
              </div>
            )}
            <small>
              {n(gaps.count)} intervals · {n(gaps.rallies)} rallies
            </small>
          </div>
          <Distribution
            key={String(byLength)}
            title={byLength ? 'Average time by rally length' : 'Intervals by duration'}
            legend={
              byLength
                ? 'Shots per rally · Mean time · Interval count'
                : 'Seconds between shots · Count · Share'
            }
            bars={bars}
          />
        </div>
      )}
    </section>
  )
}

function ShotMix({ summary: s, player }: { summary: RallySummary; player: number }) {
  const [expanded, expand] = useState(false)
  const [active, inspect] = useState<number | null>(null)
  const individual = s.players[player]
  const total = individual?.own ?? s.contacts
  const rows = s.types
    .map((row) => ({
      key: row.key,
      all: row.total,
      count: player < 0 ? row.total : row.counts[player],
    }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count)
  // A shared axis keeps bars comparable when switching players in the same set.
  const peakShare = Math.max(
    ...s.types.flatMap((row) => row.counts.map((count, i) => count / (s.players[i].own || 1))),
  )
  const scale = Math.max(10, Math.ceil(peakShare * 10) * 10)

  const ticks = scale <= 40 ? scale / 10 : scale % 20 === 0 ? scale / 20 : 2
  const visible = expanded ? rows : rows.slice(0, 6)
  const shown = visible.reduce((sum, row) => sum + row.count, 0)
  const current = active === null ? null : visible[active]
  const difference = current ? (current.count / total - current.all / s.contacts) * 100 : 0
  return (
    <section tabIndex={-1} data-breakdown="shots" className={css.mix} aria-label="Shot distribution">
      <div className={css.head}>
        <h2>Shot distribution</h2>
        {rows.length > 6 && (
          <button
            type="button"
            className="ui-btn"
            data-size="sm"
            data-variant="ghost"
            aria-expanded={expanded}
            onClick={() => {
              inspect(null)
              expand(!expanded)
            }}
          >
            {expanded ? 'Show top 6 ↑' : 'Show all ' + rows.length + ' shot types ↓'}
          </button>
        )}
      </div>
      <div className={css.caption} aria-live="polite">
        <b>{n(total)} shots</b>{' '}
        {individual
          ? individual.share === null
            ? ''
            : '· ' + individual.share.toFixed(1) + '% of pair shots'
          : '· All four players'}{' '}
        · {n(s.complete)} complete rallies
      </div>
      {total ? (
        <>
          <div className={css.labels} aria-hidden>
            <span>Shot type</span>
            <span className={css.axis}>
              {Array.from({ length: ticks + 1 }, (_, i) => (
                <span key={i} style={{ left: (i * 100) / ticks + '%' }}>
                  {(i * scale) / ticks}%
                </span>
              ))}
            </span>
            <span>Count</span>
            <span>Share</span>
          </div>
          <div
            className={css.rows}
            onPointerLeave={() => inspect(null)}
            style={{ '--step': 100 / ticks + '%' } as CSSProperties}
          >
            {visible.map(({ key, count, all }, i) => {
              const share = shareOf(count, total)
              return (
                <div
                  key={key}
                  className={css.row}
                  role="group"
                  tabIndex={0}
                  aria-label={
                    shots[key] +
                    ' · ' +
                    n(count) +
                    ' of ' +
                    n(total) +
                    ' shots · ' +
                    share +
                    (individual ? ' · All players ' + shareOf(all, s.contacts) : '')
                  }
                  data-active={active === i}
                  onPointerEnter={() => inspect(i)}
                  onFocus={() => inspect(i)}
                  onBlur={() => inspect(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') inspect(null)
                  }}
                  style={{ '--i': Math.min(i, 6) } as CSSProperties}
                >
                  <span>{shots[key]}</span>
                  <div className={css.track} aria-hidden>
                    <div style={{ width: ((count / total) * 10000) / scale + '%' }} />
                    {individual && (
                      <span
                        className={css.marker}
                        style={{ left: ((all / s.contacts) * 10000) / scale + '%' }}
                      />
                    )}
                  </div>
                  <span>{n(count)}</span>
                  <b>{share}</b>
                </div>
              )
            })}
          </div>
          <div className={css.readout} aria-live="polite">
            {current ? (
              <span key={current.key}>
                <b>{shots[current.key]}</b>
                {individual ? (
                  <>
                    <span className={css.reference} /> All players <b>{shareOf(current.all, s.contacts)}</b>
                    <strong>
                      {difference > 0 ? '+' : ''}
                      {difference.toFixed(1)} pp
                    </strong>
                  </>
                ) : (
                  <>
                    {' '}
                    · {n(current.count)} of {n(total)} shots · <b>{shareOf(current.count, total)}</b>
                  </>
                )}
              </span>
            ) : (
              <span>
                <b>{visible.length < rows.length ? 'Top 6' : 'All ' + visible.length} shot types</b> ·{' '}
                {n(shown)} shots · {shareOf(shown, total)}
              </span>
            )}
          </div>
        </>
      ) : (
        <p>No shots for this player in the complete rallies.</p>
      )}
    </section>
  )
}

export function RallyPlayerPicker({ players, player, select, label }: {
  players: Player[]
  player: number
  select: (index: number) => void
  label: string
}) {
  return (
    <div
      className={'pw-switcher ' + css.people}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className="ui-btn"
        aria-pressed={player === -1}
        data-variant={player === -1 ? 'primary' : 'ghost'}
        onClick={() => select(-1)}
      >
        All players
      </button>
      {players.map((p, i) => (
        <button
          type="button"
          key={p.id}
          className="ui-btn"
          aria-pressed={player === i}
          aria-label={p.name}
          data-variant={player === i ? 'primary' : 'ghost'}
          onClick={() => select(i)}
        >
          <img alt="" src={p.avatar || '/scouting/player-placeholder.svg'} width={30} height={30} />
          <span>{p.shortName}</span>
        </button>
      ))}
    </div>
  )
}

export function RallyShots({
  summary: s,
  players,
  scope,
  view,
  selectedPlayer,
  onPlayer,
}: {
  summary: RallySummary
  players: Player[]
  scope: string
  view: 'shots' | 'pace'
  selectedPlayer?: number | null
  onPlayer?: (index: number | null) => void
}) {
  const [localPlayer, setLocalPlayer] = useState(-1)
  const player = selectedPlayer === undefined ? localPlayer : (selectedPlayer ?? -1)
  const select = (index: number) => {
    if (onPlayer) onPlayer(index === -1 ? null : index)
    else setLocalPlayer(index)
  }
  const pace = view === 'pace'
  const individual = s.players[player]
  const duration = s.timed ? time(s.seconds) : '—'
  return (
    <section className={'panel ' + css.shell} aria-label={pace ? 'Rally pace and timing' : 'Tracked shots'}>
      <RallyPlayerPicker players={players} player={player} select={select}
        label={pace ? 'Contact time player' : 'Shot distribution player'} />
      {pace ? (
        <div className={css.grid}>
          <div className={css.pace} role="group" aria-label="Rally pace" tabIndex={-1} data-breakdown="pace">
            <div className={css.head}>
              <h2>
                <PressureGauge size={19} />
                Rally pace
              </h2>
              <span>{scope === 'all' ? 'Full match' : 'Set ' + scope} · All players</span>
            </div>
            <div className={css.speed}>
              {s.pace?.toFixed(1) ?? '—'} <span>shots / min</span>
            </div>
            <div className={css.detail}>
              {s.pace === null
                ? 'Rally end times unavailable'
                : (s.pace / 60).toFixed(2) + ' shots / second · ' + duration + ' active play'}
            </div>
            <div
              className={css.length}
              role="group"
              aria-label="Shots per rally"
              tabIndex={-1}
              data-breakdown="length"
            >
              <b>{s.length.toFixed(2)}</b> shots per rally
            </div>
            <Distribution
              title="Rallies by shot count"
              legend="Rallies by shot count"
              bars={s.bands.map((count, i) => ({
                label: bands[i],
                value: count,
                display: n(count),
                detail:
                  bands[i] +
                  ' shots · ' +
                  n(count) +
                  (count === 1 ? ' rally' : ' rallies') +
                  ' · ' +
                  shareOf(count, s.complete),
              }))}
            />
          </div>
          <ContactTimes
            gaps={individual?.gaps ?? s.gaps}
            playerName={players[player]?.name}
            pair={s.pairIntervals[Math.floor(player / 2)]}
          />
          <PairWins summary={s} players={players} player={player} />
        </div>
      ) : (
        <ShotMix key={scope + '-' + player} summary={s} player={player} />
      )}
      <details className={css.notes}>
        <summary>
          {s.complete} of {s.points} points with complete rallies {pace && '· ' + s.timed + ' timed '}
          <span>How it’s calculated</span>
        </summary>
        {pace ? (
          <>
            <p>
              <b>M17 · Rally pace</b> combines all four players’ shots during active play, from the valid
              serve to the logged end. Breaks and untimed rallies are excluded.{' '}
              {s.timed > 0 && (
                <>
                  {n(s.timedShots)} shots ÷ {s.seconds.toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
                  seconds × 60 = {s.pace?.toFixed(1)} shots per minute.
                </>
              )}
            </p>
            <p>
              <b>Time between contacts</b> uses consecutive shot timestamps in complete rallies. A serve
              starts the first interval. Time after the final contact and breaks between points are excluded.
              Each interval belongs to the next hitter. If an opponent hits at 3.00 s and you hit at 3.80 s,
              your interval is 0.80 s. Your partner gets a different set of incoming shots. The pair average
              divides both partners’ total interval time by their combined number of intervals.
              An interval exactly on a boundary goes
              in the higher band. Rally length groups intervals by the total shots in their rally.
            </p>
            <p>
              <b>M12 · Shots per rally</b> counts the valid serve once and excludes first faults.{' '}
              {n(s.contacts)} shots ÷ {n(s.complete)} complete rallies = {s.length.toFixed(2)}. Each bar
              counts all rallies in that shot range, regardless of which pair won the point.
            </p>
            <p>
              <b>Pair win rate</b> divides points won by the pair by all complete rallies in that shot range.
              Both partners share the result, including points won through opponent errors. Rally share uses
              all complete rallies in the selected match or set.
            </p>
          </>
        ) : (
          <p>
            <b>Shot distribution</b> includes every shot type in these rallies. Percentages use the selected
            player’s shots or all four players’ shots.
            {individual && (
              <>
                {' '}
                <b>M19 · Shot share</b> uses {n(individual.own)} of {n(individual.pairShots)} pair shots.
              </>
            )}
          </p>
        )}
      </details>
    </section>
  )
}
