'use client'
import { useEffect, useRef, useState } from 'react'
import { labels, type Clip, type Entry } from './catalog'
import { bounds, fps, preset, type Assets, type Edit } from './reel-model'
import { graphics, paint, encode, type Graphics } from './reel-render'
import s from './reel.module.css'

export type Selection = { clip: Clip; mode: string }
type Props = Selection & { entry: Entry; video: string; close: () => void }
const modes = ['Shot', 'Build-up', 'Full rally']
const seconds = (frames: number) => (frames / fps).toFixed(2) + 's'
const ghost = { className: 'ui-btn', 'data-size': 'sm', 'data-variant': 'ghost' } as const
const primary = { className: 'ui-btn', 'data-variant': 'primary' } as const
async function load(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: 'no-store', signal })
  if (response.status === 409)
    throw Error('The saved score or recording changed. Reload Shot Explorer to continue.')
  if (!response.ok) throw Error('Reel data is unavailable for this recording. Please reopen the shot.')
  return (await response.json()) as Assets
}
export default function ReelEditor(props: Props) {
  const { clip, entry, close } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [bundle, setBundle] = useState<{ data: Assets; images: Graphics } | null>(null)
  const url =
    '/scouting/shot-explorer/reel?' +
    new URLSearchParams({
      match: entry.id,
      video: entry.video,
      revision: String(entry.revision),
      point: String(clip.point.number),
      rally: clip.point.id,
    })
  useEffect(() => {
    const el = dialog.current!
    const ctrl = new AbortController()
    el.showModal()
    async function prepare() {
      const data = await load(url, ctrl.signal)
      bounds(data, clip)
      const images = await graphics(data)
      if (!ctrl.signal.aborted) setBundle({ data, images })
    }
    void prepare().catch((e) => {
      if (!ctrl.signal.aborted) setError(e.message)
    })
    return () => {
      ctrl.abort()
      el.close()
    }
  }, [url, clip])
  return (
    <dialog ref={dialog} className={s.dialog} aria-label="Create reel" onCancel={close}>
      <header>
        <h2>Create reel</h2>
        <button {...ghost} aria-label="Close reel editor" onClick={close}>
          ✕
        </button>
      </header>
      {bundle ? (
        <Studio {...props} {...bundle} url={url} />
      ) : (
        <p className={s.wait} role={error ? 'alert' : 'status'}>
          {error || 'Checking the recording and score…'}
        </p>
      )}
    </dialog>
  )
}

function Studio({
  clip,
  mode,
  video,
  data,
  images,
  url,
}: Props & { data: Assets; images: Graphics; url: string }) {
  const { low, high, hit } = bounds(data, clip)
  const [active, setActive] = useState(mode)
  const [edit, setEdit] = useState<Edit>(() => ({
    ...preset(data, clip, mode),
    score: true,
    audio: true,
    wide: false,
  }))
  const [frame, setFrame] = useState(hit)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [listen, setListen] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [file, setFile] = useState<{ href: string; size: number } | null>(null)
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const source = useRef<HTMLVideoElement>(null)
  const job = useRef<AbortController | null>(null)
  const busy = progress != null
  const { from, to } = edit
  const name = 'PadelLabs-P' + clip.point.number + '-shot-' + (clip.index + 1) + '.mp4'
  useEffect(
    () => () => {
      job.current?.abort()
    },
    [],
  )
  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file.href)
    },
    [file],
  )
  useEffect(() => {
    const el = source.current!,
      ctx = canvas.current!.getContext('2d', { alpha: false })!
    let animation = 0
    const draw = () => {
      if (el.seeking || el.readyState < 2) return
      const f = Math.min(to - 1, Math.max(from, Math.round(el.currentTime * fps)))
      paint(ctx, (...args) => ctx.drawImage(el, ...args), f, data, images, edit)
      setFrame(f)
    }
    const tick = () => {
      if (el.paused) return
      if (!el.seeking && el.currentTime >= to / fps - 0.005) {
        el.pause()
        el.currentTime = (to - 1) / fps
        return
      }
      draw()
      animation = requestAnimationFrame(tick)
    }
    function play() {
      cancelAnimationFrame(animation)
      tick()
    }
    el.addEventListener('seeked', draw)
    el.addEventListener('play', play)
    draw()
    return () => {
      cancelAnimationFrame(animation)
      el.removeEventListener('seeked', draw)
      el.removeEventListener('play', play)
    }
  }, [data, images, edit, from, to])
  function seek(f: number) {
    const el = source.current!
    el.pause()
    el.currentTime = f / fps
  }
  function change(patch: Partial<Edit>) {
    setEdit({ ...edit, ...patch })
    setFile(null)
    setError('')
  }
  function choose(m: string) {
    const p = preset(data, clip, m)
    setActive(m)
    change(p)
    seek(p.from)
  }
  function toggle() {
    const el = source.current!
    if (!el.paused) {
      el.pause()
      return
    }
    if (frame === hit || frame >= to - 1 || el.currentTime < from / fps) el.currentTime = from / fps
    void el.play().catch(() => setError('Could not start the preview. Please try again.'))
  }
  function stop() {
    job.current?.abort()
    job.current = null
    setProgress(null)
  }
  async function render() {
    if (job.current) return
    const controller = new AbortController()
    job.current = controller
    source.current?.pause()
    setError('')
    setProgress(0)
    try {
      const verified = await load(url, controller.signal)
      if (JSON.stringify(verified) !== JSON.stringify(data))
        throw Error('The score or framing changed. Reopen this shot.')
      const blob = await encode(video, data, images, edit, controller.signal, setProgress)
      if (!controller.signal.aborted) setFile({ href: URL.createObjectURL(blob), size: blob.size })
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Export failed. Try again.')
    } finally {
      if (job.current === controller) {
        job.current = null
        setProgress(null)
      }
    }
  }
  return (
    <div className={s.body}>
      <section className={s.preview}>
        <video
          hidden
          preload="auto"
          ref={source}
          src={video}
          playsInline
          muted={!listen || !edit.audio}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            if (v.videoWidth !== 1920 || v.videoHeight !== 1080 || v.duration * fps < high) {
              setError('The recording does not match the camera path.')
              return
            }
            v.currentTime = hit / fps
          }}
          onSeeked={() => setReady(true)}
          onError={() => {
            setReady(false)
            setError('Recording unavailable. Reopen the shot to retry.')
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <div className={s.screen}>
          <canvas
            ref={canvas}
            width="1080"
            height="1920"
            aria-label="Vertical video preview"
            onClick={() => {
              if (ready && !busy) toggle()
            }}
          />
          {!ready && <span>Loading video…</span>}
        </div>
        <div className={s.playback}>
          <button
            {...ghost}
            disabled={!ready || busy}
            aria-label={playing ? 'Pause preview' : 'Play preview'}
            onClick={toggle}
          >
            {playing ? 'Ⅱ' : '▶'}
          </button>
          <input
            type="range"
            min={from}
            max={to - 1}
            aria-label="Preview position"
            value={frame}
            disabled={!ready || busy}
            onChange={(e) => seek(+e.target.value)}
          />
          <button
            {...ghost}
            disabled={!edit.audio}
            onClick={() => setListen(!listen)}
            aria-label={listen ? 'Mute preview' : 'Unmute preview'}
          >
            {listen ? 'Mute' : 'Sound'}
          </button>
        </div>
      </section>
      <div className={s.panel}>
        <small>
          Set {clip.point.set} · Point {clip.point.number} · Shot {clip.index + 1}
        </small>
        <h3>
          {clip.name} · {labels[clip.shot] ?? clip.shot}
        </h3>
        <fieldset disabled={!ready || busy}>
          <div className={s.line}>
            <strong>Clip length</strong>
            <b>{seconds(to - from)}</b>
          </div>
          <div className={s.options}>
            {modes.map((m) => (
              <button
                key={m}
                className="ui-btn"
                data-size="sm"
                data-variant={active === m ? 'primary' : 'ghost'}
                aria-pressed={active === m}
                onClick={() => choose(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <div className={s.trim}>
            <div>
              <i
                style={{
                  left: (100 * (from - low)) / (high - low) + '%',
                  right: (100 * (high - to)) / (high - low) + '%',
                }}
              />
              <b title="Selected contact" style={{ left: (100 * (hit - low)) / (high - low) + '%' }} />
            </div>
            <input
              aria-label="Trim start"
              type="range"
              min={low}
              max={high}
              value={from}
              aria-valuetext={seconds(from - low)}
              onChange={(e) => {
                const f = Math.min(+e.target.value, hit, to - 15)
                setActive('Custom')
                change({ from: f })
                seek(f)
              }}
            />
            <input
              aria-label="Trim end"
              type="range"
              min={low}
              max={high}
              value={to}
              aria-valuetext={seconds(to - low)}
              onChange={(e) => {
                const f = Math.max(+e.target.value, hit + 1, from + 15)
                setActive('Custom')
                change({ to: f })
                seek(f - 1)
              }}
            />
          </div>
          <div className={s.line}>
            <small>{seconds(from - low)}</small>
            <small>Contact {seconds(hit - low)}</small>
            <small>{seconds(to - low)}</small>
          </div>
          <hr />
          <strong>Framing</strong>
          <div className={s.options}>
            {['Follow play', 'Full court'].map((m, i) => (
              <button
                key={m}
                className="ui-btn"
                data-size="sm"
                data-variant={edit.wide === !!i ? 'primary' : 'ghost'}
                aria-pressed={edit.wide === !!i}
                onClick={() => {
                  source.current?.pause()
                  change({ wide: !!i })
                }}
              >
                {m}
              </button>
            ))}
          </div>
          {!edit.wide && data.gap > 1 && (
            <p role="status">Check the crop. Tracking is uncertain for {data.gap.toFixed(1)}s.</p>
          )}
          <label>
            Scoreboard
            <input
              type="checkbox"
              checked={edit.score}
              onChange={() => {
                source.current?.pause()
                change({ score: !edit.score })
              }}
            />
          </label>
          <label>
            Match audio
            <input
              type="checkbox"
              checked={edit.audio}
              onChange={() => {
                source.current?.pause()
                change({ audio: !edit.audio })
              }}
            />
          </label>
        </fieldset>
        <div className={s.actions}>
          {error && <p role="alert">{error}</p>}
          {busy ? (
            <>
              <progress value={progress} max={100} />
              <div className={s.line}>
                <span role="status">{progress ? 'Rendering · ' + progress + '%' : 'Preparing export…'}</span>
                <button {...ghost} onClick={stop}>
                  Cancel
                </button>
              </div>
            </>
          ) : file ? (
            <>
              <div className={s.line}>
                <strong>MP4 ready</strong>
                <small>{(file.size / 1e6).toFixed(1)} MB</small>
              </div>
              <a {...primary} href={file.href} download={name}>
                Save MP4
              </a>
            </>
          ) : (
            <>
              <small>9:16 · 1080 × 1920 · 30 fps</small>
              <button {...primary} disabled={!ready} onClick={render}>
                Export MP4
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
