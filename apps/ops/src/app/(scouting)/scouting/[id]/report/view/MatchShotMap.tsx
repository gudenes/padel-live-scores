'use client'

import { useMemo, useState } from 'react'
import type { ReportView } from '@/lib/scouting/report-view'
import type { MatchReviewContext } from '@/lib/scouting/review-context'
import { useAnalysisResult } from '@/lib/scouting/use-analysis-result'
import { useShotMap } from '@/lib/scouting/use-shot-map'
import {
  contactZones,
  conversion,
  lanes,
  minimum,
  percent,
  smashOutcomes as outcomes,
} from '../../../players/analysis/smashStats'
import { HalfCourt } from '../../../players/ShotCourt'
import { profileZones } from '../../../players/analysis/profile-zones.mjs'
import { conversionDetail, matchShotSelection, smashTotals } from './match-shot-selection'
import css from './match-shot-map.module.css'

type Row = ReturnType<typeof matchShotSelection>[number]
const byOutcome = Object.fromEntries(outcomes.map((o) => [o.id, o]))
const kindLabels = { power: 'Power smash', x3: 'X3 smash', soft: 'Soft smash' }
// A saved report needs a single tracking lookup each time the map is opened.
export default function MatchShotMap(props: Omit<Parameters<typeof ShotMapPanel>[0], 'reload'>) {
  const [attempt, retry] = useState(0)
  return <ShotMapPanel {...props} key={attempt} reload={() => retry((n) => n + 1)} />
}

function ShotMapPanel({
  data,
  scope,
  player,
  onPlayer,
  context,
  reload,
}: {
  reload: () => void
  data: ReportView
  scope: string
  player: number | null
  onPlayer: (i: number | null) => void
  context?: MatchReviewContext
}) {
  const report = data.scopes[scope]
  const published = useAnalysisResult(context, data.processedVideoId ?? undefined, false)
  const map = useShotMap(published.result, context)
  const rows = useMemo(
    () =>
      matchShotSelection(
        report,
        data.players,
        map.data?.matchId === context?.matchId ? (map.data?.events ?? []) : [],
        player,
      ),
    [report, data.players, map.data, context?.matchId, player],
  )
  const totals = smashTotals(report, data.players, player, rows)
  const attempts = totals.n
  const loading = !!context && (!published.loaded || map.loading)
  const mapped = rows.filter((r): r is Row & { xy: [number, number] } => !!r.xy)
  const missing = attempts - mapped.length
  const missingWinners = totals.winners - conversion(mapped).winners
  return (
    <section className={'panel ' + css.shell} aria-label="Smash map">
      <RallyPlayerPicker
        players={data.players}
        player={player ?? -1}
        select={(i) => onPlayer(i < 0 ? null : i)}
        label="Smash map player"
      />
      <div className={css.title}>
        <h2>Smash map</h2>
        <span>{scope === 'all' ? 'Full match' : 'Set ' + (Number(scope) + 1)}</span>
      </div>
      <div className={css.stats}>
        <div>
          Smash attempts
          <b>{attempts}</b>
        </div>
        <div>
          Converted<b>{totals.made}</b>
          <small>{conversionDetail(totals)}</small>
        </div>
        <div>
          Effectiveness<b>{percent(totals.made, attempts)}</b>
        </div>
        <div>
          Mapped
          <b>
            {!attempts
              ? '—'
              : loading
                ? '…'
                : published.failed || map.error
                  ? '—'
                  : mapped.length + ' / ' + attempts}
          </b>
          {!loading && !map.error && !published.failed && missing > 0 && mapped.length > 0 && (
            <small>
              {missing === 1 && missingWinners === 1 ? '1 winner unmapped' : missing + ' unmapped'}
            </small>
          )}
        </div>
      </div>
      {!attempts ? (
        <p role="status">No recorded smashes for this selection.</p>
      ) : loading ? (
        <p role="status">Locating smashes on the court…</p>
      ) : published.failed || map.error ? (
        <p role="alert">
          Smash locations could not load.{' '}
          <button
            type="button"
            className="ui-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={published.failed ? reload : map.retry}
          >
            Retry
          </button>
        </p>
      ) : !mapped.length ? (
        <p role="status">
          No contact positions are available for this selection. The totals include unmapped smashes.
        </p>
      ) : (
        <SelectionCourt
          key={[scope, player, map.data?.revision].join(':')}
          rows={mapped}
          players={data.players}
        />
      )}
    </section>
  )
}

function SelectionCourt({
  rows,
  players,
}: {
  players: { shortName: string }[]
  rows: (Row & { xy: [number, number] })[]
}) {
  const [zone, setZone] = useState(-1)
  const [preview, setPreview] = useState<number | null>(null)
  const [filter, setFilter] = useState('')
  const [pin, setPin] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const zones = contactZones(rows)
  const highlight = zones[preview ?? zone]
  const selected = zones[zone]
  const area = selected?.rows ?? rows
  const summary = conversion(area)
  const visible = area.filter((r) => !filter || r.result === filter)
  const index = hover ?? pin
  const current = visible[index] ?? visible[0]
  function choose(i: number) {
    setPin(i)
    setHover(null)
  }
  function pick(i: number) {
    choose(0)
    setFilter('')
    setPreview(null)
    setZone(i === zone ? -1 : i)
  }
  return (
    <div className={css.layout}>
      <div className={css.court}>
        <HalfCourt
          label="Smash locations, player facing the net"
          focused={index}
          setFocused={setHover}
          onSelect={choose}
          markers={visible.map((row, i) => ({
            x: row.xy[0],
            y: row.xy[1],
            index: i,
            label:
              'Point ' +
              row.point +
              ' · ' +
              (row.kind ? kindLabels[row.kind] : 'Smash') +
              ' · ' +
              byOutcome[row.result].label,
            color: byOutcome[row.result].color,
            muted: false,
          }))}
        >
          <g stroke="#fff" strokeDasharray="2 2" strokeWidth=".7" opacity=".55" pointerEvents="none">
            {lanes.slice(1).map((lane, i) => (
              <line key={lane} x1={10 + ((i + 1) * 200) / 3} x2={10 + ((i + 1) * 200) / 3} y1={17} y2={217} />
            ))}
            {profileZones.slice(1).map((z) => (
              <line key={z.key} x1={10} x2={210} y1={17 + z.near * 20} y2={17 + z.near * 20} />
            ))}
          </g>
          {highlight && (
            <rect
              x={10 + (highlight.column * 200) / 3}
              width={200 / 3}
              y={17 + highlight.depth.near * 20}
              height={(highlight.depth.far - highlight.depth.near) * 20}
              fill="#bafb46"
              fillOpacity=".22"
              stroke="#bafb46"
              pointerEvents="none"
            />
          )}
        </HalfCourt>
      </div>
      <div className={css.controls}>
        <div className={css.head}>
          <h3>Effectiveness by zone</h3>
          {selected ? (
            <button
              className="ui-btn"
              data-size="sm"
              data-variant="ghost"
              type="button"
              onClick={() => pick(-1)}
            >
              Clear zone ×
            </button>
          ) : (
            <span>Converted / attempts</span>
          )}
        </div>
        <div className={css.matrix} role="group" aria-label="Smash contact zones">
          <span />
          {lanes.map((lane) => (
            <span key={lane}>{lane}</span>
          ))}
          {profileZones.map((depth, band) => (
            <div className={css.band} key={depth.key}>
              <div>
                {depth.label}
                <small>
                  {depth.near}–{depth.far} m
                </small>
              </div>
              {zones.slice(band * 3, band * 3 + 3).map((z) => {
                const { n, made } = conversion(z.rows)
                return (
                  <button
                    type="button"
                    key={z.i}
                    className={'ui-btn ' + css.zone}
                    data-variant="ghost"
                    aria-label={z.name + ', ' + made + ' of ' + n + ' converted'}
                    aria-pressed={zone === z.i}
                    disabled={!n}
                    onMouseEnter={() => setPreview(z.i)}
                    onMouseLeave={() => setPreview(null)}
                    onFocus={() => setPreview(z.i)}
                    onBlur={() => setPreview(null)}
                    onClick={() => pick(z.i)}
                  >
                    {n ? (
                      <>
                        <b>
                          {made} / {n}
                        </b>
                        {(n >= minimum || zone === z.i) && <small>{percent(made, n)}</small>}
                      </>
                    ) : (
                      '—'
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <div className={css.conversion} aria-live="polite">
          <b>{percent(summary.made, summary.n)}</b>
          <div>
            <strong>{selected?.name ?? 'All mapped smashes'}</strong>
            <span>
              {summary.made} of {summary.n} converted{summary.n < minimum ? ' · Small sample' : ''}
            </span>
          </div>
        </div>
        <div role="group" aria-label="Filter court by outcome" className={css.filters}>
          {outcomes.map((o) => {
            if (!rows.some((r) => r.result === o.id)) return null
            const count = area.filter((r) => r.result === o.id).length
            return (
              <button
                type="button"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                key={o.id}
                aria-pressed={filter === o.id}
                disabled={!count}
                onClick={() => {
                  choose(0)
                  setFilter(filter === o.id ? '' : o.id)
                }}
              >
                <i style={{ background: o.color }} />
                {o.label} <b>{count}</b>
              </button>
            )
          })}
        </div>
        {current && (
          <div className={css.detail}>
            <div aria-live="polite">
              <strong>
                Point {current.point} · {current.kind ? kindLabels[current.kind] : 'Smash'} ·{' '}
                {byOutcome[current.result].label}
              </strong>
              <div>
                {players[current.player].shortName} · {(10 - current.xy[1]).toFixed(1)} m from net · Point{' '}
                {current.won ? 'won' : 'lost'}
              </div>
            </div>
            <div className={css.nav}>
              <button
                type="button"
                aria-label="Previous smash"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                disabled={visible.length < 2}
                onClick={() => choose((index + visible.length - 1) % visible.length)}
              >
                ←
              </button>
              {index + 1} / {visible.length}
              <button
                type="button"
                aria-label="Next smash"
                className="ui-btn"
                data-size="sm"
                data-variant="ghost"
                disabled={visible.length < 2}
                onClick={() => choose((index + 1) % visible.length)}
              >
                →
              </button>
            </div>
          </div>
        )}
        <p>
          A smash converts when it wins outright or the opponent misses the next shot. Zones use mapped
          contacts only. Select a zone to see its rate.
        </p>
      </div>
    </div>
  )
}

function RallyPlayerPicker({
  players,
  player,
  select,
  label,
}: {
  players: ReportView['players']
  player: number
  select: (index: number) => void
  label: string
}) {
  return (
    <div className={'pw-switcher ' + css.people} role="group" aria-label={label}>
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
