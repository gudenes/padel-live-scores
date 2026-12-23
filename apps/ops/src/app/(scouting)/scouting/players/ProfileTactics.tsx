'use client'

import { useState } from 'react'
import { shots, type Shot } from '@/lib/scouting/shots'
import { shotColor } from '@/lib/scouting/shot-colors'
import { type PlayerTactics } from '@/lib/scouting/intelligence/player-tactics'
import CourtPanel, { type CourtSource } from './ShotCourt'
import ServeCourt from './ServeCourt'
import ContextHint from '@/components/ContextHint'
import css from './profile-tactics.module.css'

function percent(n: number, total: number) {
  if (!total) return '—'
  const value = Math.round((100 * n) / total)
  if (value === 0 && n > 0) return '<1%'
  if (value === 100 && n < total) return '>99%'
  return value + '%'
}
function Help({ label, text }: { label: string; text: string }) {
  return (
    <button type="button" className={css.help} aria-label={'About ' + label}>
      i<ContextHint label={label} text={text} />
    </button>
  )
}

function ShotSelection({ counts, source }: { counts: PlayerTactics['shots']; source?: CourtSource }) {
  const [expanded, setExpanded] = useState(false)
  const [active, setActive] = useState<Shot | null>(null)
  const items = (Object.keys(counts) as Shot[]).sort((a, b) => counts[b]! - counts[a]!)
  const total = items.reduce((sum, key) => sum + counts[key]!, 0)
  const highlighted = active && counts[active] ? active : null
  const toggle = (
    <>
      {' '}
      {items.length > 4 && (
        <button
          className={css.toggle}
          aria-expanded={expanded}
          type="button"
          onClick={() => {
            setActive(null)
            setExpanded(!expanded)
          }}
        >
          {expanded ? 'Show fewer ↑' : 'All ' + items.length + ' types ↓'}
        </button>
      )}
    </>
  )
  const mix = (
    <>
      {total ? (
        <div className={css.mix}>
          <div className={css.ring} aria-hidden="true">
            <svg viewBox="0 0 100 100">
              {items.map((key, index) => {
                const size = (counts[key]! / total) * 100
                const start = (100 * items.slice(0, index).reduce((sum, id) => sum + counts[id]!, 0)) / total
                const length = items.length === 1 ? size : size - Math.min(0.45, size * 0.12)
                return (
                  <circle
                    key={key}
                    r="41"
                    cx="50"
                    cy="50"
                    pathLength="100"
                    fill="none"
                    stroke={shotColor(key)}
                    strokeDasharray={length + ' ' + (100 - length)}
                    strokeDashoffset={-start}
                    strokeWidth={highlighted === key ? 15 : 11}
                    opacity={!highlighted || highlighted === key ? 1 : 0.25}
                  />
                )
              })}
            </svg>
            <div>
              <b>{highlighted ? counts[highlighted] : total.toLocaleString('en')}</b>
              <small>{highlighted ? 'shots' : 'tagged shots'}</small>
            </div>
          </div>
          <div className={css.list}>
            {(expanded ? items : items.slice(0, 4)).map((key) => (
              <button
                type="button"
                key={key}
                aria-label={
                  shots[key] +
                  ', ' +
                  counts[key] +
                  ' of ' +
                  total +
                  ' tagged shots, ' +
                  percent(counts[key]!, total)
                }
                onMouseEnter={() => setActive(key)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(key)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(key)}
                data-active={highlighted === key}
              >
                <i style={{ background: shotColor(key) }} />
                <span>{shots[key]}</span>
                <small>{counts[key]}</small>
                <b>{percent(counts[key]!, total)}</b>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p>No shots tagged for this period.</p>
      )}
    </>
  )
  if (source)
    return (
      <CourtPanel source={source}>
        <div className={css.mixSummary}>
          <small>All tagged rally shots</small>
          {toggle}
        </div>
        {mix}
      </CourtPanel>
    )
  return (
    <section className={css.card} aria-label="Shot selection">
      <header>
        <h2>Shot selection</h2>
        <Help
          label="Shot selection"
          text="Share of tagged shots during rallies, including returns and finishing shots. Serves and unclassified touches are excluded. In partially tagged matches, finishing shots may be overrepresented."
        />
        {toggle}
      </header>
      {mix}
    </section>
  )
}

export default function ProfileTactics({ stats, court }: { stats: PlayerTactics; court?: CourtSource }) {
  return (
    <div className={css.cards} data-court={!!court}>
      <ShotSelection counts={stats.shots} source={court} />
      <ServeCourt stats={stats} />
    </div>
  )
}
