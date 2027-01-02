'use client'
import { ReelIdeas } from './ReelIdeas'
import type { Idea } from './reel-ideas'
import type { Language } from './reel-tactics'
import type { Entry } from './catalog'
import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { labels, outcomes, range, type Clip } from './catalog'
import { momentCaption, runtime } from './moments'
import { animatePlayer } from './playerMotion'
import s from './explorer.module.css'

export type PlayerSelection = {
  moments?: { titles: ReadonlyMap<number, string>; ranking?: { hook: string; detail: string }[] }
  source?: HTMLElement
  poster?: string
  list: Clip[]
  index: number
  auto: boolean
}

type Props = PlayerSelection & {
  canReview: boolean
  entry: Entry
  create?: (c: Clip, mode: string, idea?: Idea, language?: Language) => void
  video: string
  report: string
  all: Map<string, Clip>
  close: () => void
}
const modes = ['Shot', 'Build-up', 'Full rally']
const button = { className: 'ui-btn', 'data-size': 'sm', 'data-variant': 'ghost' } as const
export default function Viewer({
  source,
  poster,
  create,
  canReview,
  entry,
  video,
  report,
  list,
  index,
  auto,
  all,
  moments,
  close,
}: Props) {
  const [position, setPosition] = useState(index)
  const [selected, setSelected] = useState<Clip | null>(null)
  const [mode, setMode] = useState(moments ? 'Full rally' : modes[0])
  const [failed, setFailed] = useState(!video)
  const [playing, setPlaying] = useState(auto)
  const dialog = useRef<HTMLDialogElement>(null)
  const media = useRef<HTMLVideoElement>(null)
  const current = selected ?? list[position]
  const [from, to] = range(current, mode)
  function go(next: number) {
    if (next < 0 || next >= list.length) return
    setSelected(null)
    if (moments) setMode('Full rally')
    setPosition(next)
  }
  const motion = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    const opening = animatePlayer(el, source)
    motion.current = opening
    // Release the clip once open so the shadow and focus outlines are visible.
    if (opening) opening.onfinish = () => opening.cancel()
    return () => {
      motion.current?.cancel()
      el.close()
      source?.closest('button')?.focus({ preventScroll: true })
    }
  }, [source])
  function dismiss() {
    const el = dialog.current
    if (!el || el.hasAttribute('data-closing')) return
    el.dataset.closing = ''
    media.current?.pause()
    const opening = motion.current
    if (opening?.playState === 'running') {
      // A quick Escape should retrace only the part already played.
      opening.onfinish = close
      opening.reverse()
      return
    }
    opening?.cancel()
    const closing = animatePlayer(el, source, true)
    motion.current = closing
    if (closing) closing.onfinish = close
    else close()
  }
  useEffect(() => {
    const el = media.current
    if (!el) return
    const play = () => {
      if (dialog.current?.hasAttribute('data-closing')) return
      if (el.duration < to) {
        setFailed(true)
        return
      }
      el.currentTime = from
      void el.play().catch(() => {})
    }
    if (el.readyState >= 1) play()
    else el.addEventListener('loadedmetadata', play, { once: true })
    return () => {
      el.removeEventListener('loadedmetadata', play)
      el.pause()
    }
  }, [current, mode, from, to])
  useEffect(() => {
    dialog.current
      ?.querySelector('[aria-label="Rally sequence"] [aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [current])
  const pick = moments?.ranking?.[position]
  const full =
    moments && mode === 'Full rally'
      ? pick ? { title: '#' + (position + 1) + ' · ' + pick.hook, detail: pick.detail }
        : momentCaption(list[position], moments.titles.get(current.point.number))
      : null
  return (
    <dialog
      className={s.modal}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      aria-label="Shot player"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
      onKeyDown={(e) => {
        if (e.target === media.current || e.currentTarget.hasAttribute('data-closing')) return
        if (e.key === 'ArrowRight') go(position + 1)
        if (e.key === 'ArrowLeft') go(position - 1)
      }}
    >
      <div>
        <header>
          <h2>{full ? full.title : current.name + ' · ' + (labels[current.shot] ?? current.shot)}</h2>
          <button {...button} aria-label="Close shot player" onClick={dismiss}>
            ✕
          </button>
        </header>
        <p>
          Set {current.point.set} · P{current.point.number} ·{' '}
          {full
            ? full.detail + ' · ' + runtime(current)
            : 'Shot ' + (current.index + 1) + ' · ' + (outcomes[current.outcome] ?? current.outcome)}
        </p>
        <div className={s.modes}>
          {modes.map((m) => (
            <button
              key={m}
              className="ui-btn"
              data-size="sm"
              data-variant={mode === m ? 'primary' : 'ghost'}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m}
            </button>
          ))}
          {create && (
            <button
              className="ui-btn"
              data-variant="primary"
              data-size="sm"
              onClick={() => {
                media.current?.pause()
                setPlaying(false)
                create(current, mode)
              }}
            >
              Create reel
            </button>
          )}
        </div>
        {failed ? (
          <p className={s.empty} role="alert">
            {video
              ? 'This video is unavailable. Open Video review to check the source.'
              : 'No local recording. Explore the rally sequence below.'}
          </p>
        ) : (
          <video
            poster={current === list[index] ? poster : undefined}
            src={video}
            ref={media}
            muted
            controls
            playsInline
            onError={() => setFailed(true)}
            onPlay={(e) => {
              const el = e.currentTarget
              if (el.currentTime >= to || el.currentTime < from) el.currentTime = from
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget
              if (el.paused || el.seeking) return
              if (el.currentTime < from - 0.15) el.currentTime = from
              if (el.currentTime >= to) {
                el.pause()
                if (playing && position + 1 < list.length) go(position + 1)
              }
            }}
          />
        )}
        <div className={s.track} aria-label="Shot timing">
          <span style={{ left: (100 * (current.time - from)) / (to - from) + '%' }} />
        </div>
        {create && !failed && <ReelIdeas canReview={canReview} key={current.point.id} entry={entry} point={current.point}
          pause={() => { media.current?.pause(); setPlaying(false) }}
          choose={(idea, lang) => create(current, 'Full rally', idea, lang)} />}
        <div className={s.sequence} aria-label="Rally sequence">
          {current.point.items.map((item) => {
            const c = all.get(current.point.id + '-' + item.index)!
            return (
              <button
                key={c.key}
                {...button}
                aria-pressed={current.key === c.key}
                onClick={() => {
                  if (moments) setMode('Shot')
                  setSelected(c)
                  setPlaying(false)
                }}
              >
                {item.index + 1} · {c.name.split(' ').at(-1)}
                <small>{labels[c.shot] ?? c.shot}</small>
              </button>
            )
          })}
        </div>
        <footer>
          <button {...button} disabled={!position} onClick={() => go(position - 1)}>
            ← Previous
          </button>
          <span>
            {position + 1} / {list.length}
          </span>
          <button {...button} disabled={position === list.length - 1} onClick={() => go(position + 1)}>
            Next →
          </button>
          <button {...button} aria-pressed={playing} onClick={() => setPlaying(!playing)}>
            Autoplay {playing ? 'on' : 'off'}
          </button>
          <Link {...button} prefetch={false} href={report + '?point=' + encodeURIComponent(current.point.id)}>
            Video review ↗
          </Link>
        </footer>
      </div>
    </dialog>
  )
}
