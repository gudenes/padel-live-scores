'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '@/components/IconSprite'
import type { Entry } from './catalog'
import s from './match-selector.module.css'

type Option = { id: string; name: string; detail: string; keywords?: string }
type RowProps = {
  label: 'Tournament' | 'Match'
  options: Option[]
  value: string
  disabled: boolean
  select: (id: string) => void
}
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
const ghost = { className: 'ui-btn', 'data-variant': 'ghost', type: 'button' } as const

function Row({ label, options, value, disabled, select }: RowProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(value)
  const active = options.find((o) => o.id === value)!
  const words = fold(query).trim().split(/\s+/)
  const results = options.filter((o) => {
    const text = fold([o.name, o.detail, o.keywords].join(' '))
    return words.every((w) => text.includes(w))
  })
  const index = Math.max(
    0,
    results.findIndex((o) => o.id === cursor),
  )
  const current = results[index]
  const tournament = label === 'Tournament'
  function show() {
    setCursor(value)
    setQuery('')
    setOpen(true)
  }
  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  function commit(next: string) {
    close()
    if (next !== value) select(next)
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = root.current!,
      popup = menu.current!
    function position() {
      const rect = el.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom - 20
      const above = rect.top - 20
      const flip = below < 230 && above > below
      popup.dataset.above = String(flip)
      popup.style.maxHeight = Math.max(145, Math.min(390, flip ? above : below)) + 'px'
    }
    function outside(e: PointerEvent) {
      if (!el.contains(e.target as Node)) setOpen(false)
    }
    position()
    input.current?.focus({ preventScroll: true })
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])
  useLayoutEffect(() => {
    if (!open) return
    const list = menu.current?.querySelector<HTMLElement>('[role=listbox]')
    const row = list?.children[index] as HTMLElement | undefined
    if (!list || !row) return
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight
  }, [open, index, query])
  return (
    <div
      ref={root}
      className={s.field}
      data-open={open}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        {...ghost}
        ref={trigger}
        className={'ui-btn ' + s.row}
        disabled={disabled}
        aria-label={[label, active.name, active.detail].join(' ')}
        aria-haspopup="listbox"
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            show()
          }
        }}
      >
        <span className={s.label}>
          <Icon id={tournament ? 'flag' : 'list'} />
          {label}
        </span>
        <strong key={value}>{active.name}</strong>
        <span className={s.detail}>{active.detail}</span>
        <Icon id="chev" className={s.chevron} />
      </button>
      <div ref={menu} className={s.popup} aria-hidden={!open} inert={!open}>
        <div className={s.search}>
          <Icon id="search" />
          <input
            ref={input}
            role="combobox"
            aria-label={tournament ? 'Search tournaments' : 'Search matches'}
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={id}
            aria-activedescendant={current ? id + '-' + current.id : undefined}
            placeholder={tournament ? 'Search tournaments or season…' : 'Search players, round or date…'}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setCursor('')
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.preventDefault()
                close()
                return
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                if (current) commit(current.id)
                return
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                if (results.length)
                  setCursor(
                    results[(index + (e.key === 'ArrowUp' ? -1 : 1) + results.length) % results.length].id,
                  )
              }
            }}
          />
          <span aria-live="polite">
            {results.length} / {options.length}
          </span>
        </div>
        <div className={s.list} role="listbox" id={id} aria-label={label}>
          {results.map((o) => {
            const chosen = o.id === value
            return (
              <button
                key={o.id}
                {...ghost}
                role="option"
                tabIndex={-1}
                aria-label={o.name + ' ' + o.detail}
                aria-selected={chosen}
                id={id + '-' + o.id}
                data-focused={o.id === current?.id}
                className={'ui-btn ' + s.option}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commit(o.id)}
              >
                <span className={s.check}>{chosen && <Icon id="check" />}</span>
                <span className={s.name}>{o.name}</span>
                <span className={s.detail}>{o.detail}</span>
              </button>
            )
          })}
        </div>
        {!results.length && (
          <p role="status" className={s.none}>
            No {tournament ? 'tournaments' : 'matches'} found.
          </p>
        )}
      </div>
    </div>
  )
}
export default function MatchSelector({
  entries,
  current,
  pending,
  choose,
}: {
  entries: Entry[]
  current: Entry
  pending: boolean
  choose: (id: string) => void
}) {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const group = groups.get(entry.tournamentId)
    if (group) group.push(entry)
    else groups.set(entry.tournamentId, [entry])
  }
  const tournaments = Array.from(groups, ([id, matches]) => ({
    id,
    name: matches[0].tournament,
    detail: matches.length + (matches.length === 1 ? ' match' : ' matches'),
  }))
  const matches = groups.get(current.tournamentId)!.map((m) => ({
    id: m.id,
    name: m.label,
    detail: m.detail,
    keywords: m.players.map((p) => p.name).join(' '),
  }))
  return (
    <div className={s.selector} role="group" aria-label="Match selection" aria-busy={pending}>
      <Row
        label="Tournament"
        options={tournaments}
        value={current.tournamentId}
        disabled={pending}
        select={(id) => choose(groups.get(id)![0].id)}
      />
      <Row label="Match" options={matches} value={current.id} disabled={pending} select={choose} />
    </div>
  )
}
