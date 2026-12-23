'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { labels, outcomes, range, type Clip } from './catalog'
import s from './explorer.module.css'

type Props = {
  create?: (c: Clip, mode: string) => void
  video: string
  report: string
  list: Clip[]
  index: number
  auto: boolean
  all: Map<string, Clip>
  saved: string[]
  save: (clip: Clip) => void
  close: () => void
}
const modes = ['Shot', 'Build-up', 'Full rally']
const button = { className: 'ui-btn', 'data-size': 'sm', 'data-variant': 'ghost' } as const
export default function Viewer({ create, video, report, list, index, auto, all, saved, save, close }: Props) {
  const [position, setPosition] = useState(index)
  const [selected, setSelected] = useState<Clip | null>(null)
  const [mode, setMode] = useState(modes[0])
  const [failed, setFailed] = useState(!video)
  const [playing, setPlaying] = useState(auto)
  const dialog = useRef<HTMLDialogElement>(null)
  const media = useRef<HTMLVideoElement>(null)
  const current = selected ?? list[position]
  const [from, to] = range(current, mode)
  function go(next: number) {
    if (next < 0 || next >= list.length) return
    setSelected(null)
    setPosition(next)
  }
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    const el = media.current
    if (!el) return
    const play = () => {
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
  const inReel = saved.includes(current.key)
  return (
    <dialog
      className={s.modal}
      ref={dialog}
      onCancel={close}
      aria-label="Shot player"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.target === media.current) return
        if (e.key === 'ArrowRight') go(position + 1)
        if (e.key === 'ArrowLeft') go(position - 1)
        if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) save(current)
      }}
    >
      <div>
        <header>
          <h2>
            {current.name} · {labels[current.shot] ?? current.shot}
          </h2>
          <button {...button} aria-label="Close shot player" onClick={close}>
            ✕
          </button>
        </header>
        <p>
          Set {current.point.set} · P{current.point.number} · Shot {current.index + 1} ·{' '}
          {outcomes[current.outcome]}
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
          <button {...button} aria-pressed={inReel} onClick={() => save(current)}>
            {inReel ? '✓ Saved' : '+ My reel'}
          </button>
        </div>
        {failed ? (
          <p className={s.empty} role="alert">
            {video
              ? 'This video is unavailable. Open Video review to check the source.'
              : 'No local recording. Explore the rally sequence below.'}
          </p>
        ) : (
          <video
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
        <div className={s.sequence} aria-label="Rally sequence">
          {current.point.items.map((item) => {
            const c = all.get(current.point.id + '-' + item.index)!
            return (
              <button
                key={c.key}
                {...button}
                aria-pressed={current.key === c.key}
                onClick={() => {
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
