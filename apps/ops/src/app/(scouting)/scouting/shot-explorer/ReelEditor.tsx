'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { labels, type Clip, type Entry } from './catalog'
import { bounds, defaultEnding, fps, preset, reelEnd, type Assets, type Edit } from './reel-model'
import { contacts, postCaption, type Language } from './reel-tactics'
import { branding, defaultFollow, defaultMessage, displayHandle, durations, outro, type FollowDraft } from './reel-follow'
import { matchInfo } from './reel-brand'
import { sourceFrame } from './reel-quiz'
import { canMix, mixChallenges, type Question } from './quiz-outcomes'
import { customize, quizMoments, wordingError, type Wording } from './quiz-builder'
import { QuizReview } from './QuizReview'
import { useBallPath } from './use-ball-path'
import { useReelPreview } from './use-reel-preview'
import { graphics, encode, type Graphics } from './reel-render'
import s from './reel.module.css'

type Settings = Pick<Edit, 'framing' | 'header' | 'audio'> & { delay: number; lead: number; after: number; ending: number; prompt: FollowDraft }
export type Selection = {
  clip: Clip
  mode: string
  ideaIndex?: number
  quizLanguage?: Language
  question?: Question
  queue?: Clip[]
  settings?: Settings
}
type Props = Selection & {
  entry: Entry
  rallies: Clip[]
  next: (selection: Selection) => void
  video: string
  close: () => void
}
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
          {error || 'Preparing the match preview…'}
        </p>
      )}
    </dialog>
  )
}

function Studio({
  entry,
  clip,
  mode,
  quizLanguage,
  question = 'shot',
  ideaIndex,
  queue,
  settings,
  next,
  rallies,
  video,
  data,
  images,
  url,
}: Props & { data: Assets; images: Graphics; url: string }) {
  const { low, high, hit } = bounds(data, clip)
  const [prompt, setPrompt] = useState(settings?.prompt ?? defaultFollow)
  const [ending, setEnding] = useState(settings?.ending ?? defaultEnding)
  const [active, setActive] = useState(mode)
  const [trim, setEdit] = useState<Edit>(() => ({
    ...preset(data, clip, mode, ending),
    header: data.fullCourtOnly ? (settings?.header === 'off' ? 'off' : 'tournament') : settings?.header ?? (question === 'pressure' ? 'scoreboard' : 'tournament'),
    audio: settings?.audio ?? true,
    framing: settings?.framing ?? 'follow',
  }))
  const tracking = useBallPath(video, url, data, trim)
  const [videoReady, setReady] = useState(false)
  const ready = videoReady && !tracking.blocked
  const [listen, setListen] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [file, setFile] = useState<{ href: string; blob: Blob } | null>(null)
  const [error, setError] = useState('')
  const job = useRef<AbortController | null>(null)
  const busy = progress != null
  const { from, to } = trim
  const [step, setStep] = useState(0)
  const model = data.reviewModel ?? null
  const content = useRef<HTMLDivElement>(null)
  const [language, setLanguage] = useState<Language>(quizLanguage ?? 'en')
  const [overlay, setOverlay] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [copy, setCopy] = useState('')
  const hits = useMemo(() => contacts(clip.point, entry.players, from, to, language),
    [clip.point, entry.players, from, to, language])
  const [guess, setGuess] = useState(!!quizLanguage)
  const [kind, setKind] = useState<Question>(question)
  const [delay, setDelay] = useState(settings?.delay ?? 3)
  const [lead, setLead] = useState(settings?.lead ?? 18)
  const [after, setAfter] = useState(settings?.after ?? 6)
  const [headerChosen, setHeaderChosen] = useState(!!settings || !!data.fullCourtOnly)
  const [selected, setSelected] = useState<Partial<Record<Question, number>>>(() => ideaIndex == null ? {} : { [question]: ideaIndex })
  const [wording, setWording] = useState<Record<string, Wording>>({})
  const all = useMemo(() => quizMoments(clip.point, entry.players, low, high, language, delay, lead, after),
    [clip.point, entry.players, low, high, language, delay, lead, after])
  const variants = useMemo(() => from === low && to === high ? all :
    quizMoments(clip.point, entry.players, from, to, language, delay, lead, after),
    [all, clip.point, entry.players, from, to, language, delay, lead, after, low, high])
  const options = variants[kind]
  const target = selected[kind]
  const moment = target != null ? options.find(m => m.index === target) :
    (mode !== 'Full rally' ? options.find(m => m.index === clip.index) : undefined) ?? options.at(-1)
  const base = guess ? moment?.quiz : undefined
  const wordingKey = [kind, moment?.index, language].join('-')
  const custom = wording[wordingKey]
  const quiz = useMemo(() => base && custom ? customize(base, custom) : base, [base, custom])
  const showHandle = prompt.brand === 'handle' || prompt.brand === 'both'
  const handle = displayHandle(prompt.handle)
  const message = prompt.messages[language] ?? ''
  const handleIssue = showHandle && !handle
  const issue = (quiz && wordingError(quiz)) || (handleIssue ?
    'Check the Instagram handle in Style. Use 1–30 letters, numbers, underscores or single periods between characters.' : '')
  function editWording(draft: Wording) {
    setWording(old => ({ ...old, [wordingKey]: draft }))
    setCopy('')
    setFile(null)
    pause()
  }
  const mixes = useMemo(() => ({
    smash: canMix(rallies, 'smash'), pressure: canMix(rallies, 'pressure'),
  }), [rallies])
  function selectFormat(value: string) {
    pause()
    if (value === 'mix-smash' || value === 'mix-pressure') {
      const type = value === 'mix-smash' ? 'smash' : 'pressure'
      const list = mixChallenges(rallies, type)
      const first = list.find(c => c.point.id !== clip.point.id) ?? list[0]
      if (!first) return
      const header = type === 'pressure' && !headerChosen ? 'scoreboard' : trim.header
      next({ clip: first, mode: 'Full rally', question: type, queue: [first, ...list.filter(c => c !== first)],
        quizLanguage: language, settings: { framing: trim.framing, header, audio: trim.audio, delay, lead, after, ending, prompt } })
      return
    }
    seek(from)
    const enabled = value !== 'clip' && value !== 'sequence'
    setGuess(enabled)
    setOverlay(value === 'sequence')
    if (!headerChosen) setEdit(old => ({ ...old, header: value === 'pressure' ? 'scoreboard' : 'tournament' }))
    if (enabled) {
      const format = value as Question
      setKind(format)
      if (!variants[format].length && all[format].length) choose('Full rally')
    }
    setCopy('')
    setFile(null)
  }
  const queueIndex = queue?.findIndex(c => c.key === clip.key) ?? -1
  function move(delta: number) {
    if (!queue?.length || busy) return
    const target = queue[(queueIndex + delta + queue.length) % queue.length]
    next({ clip: target, mode: 'Full rally', question, queue, quizLanguage: language,
      settings: { framing: trim.framing, header: trim.header, audio: trim.audio, delay, lead, after, ending, prompt } })
  }
  const event = useMemo(() => matchInfo(entry, language), [entry, language])
  const edit = useMemo(() => ({
    ...trim, camera: tracking.camera,
    outro: outro(prompt, language),
    sequence: overlay && !quiz ? hits : undefined, quiz, event: trim.header === 'tournament' ? event : undefined,
  }), [trim, tracking.camera, hits, overlay, quiz, event, prompt, language])
  const { canvas, source, frame, end, playing, pause, toggle, playAnswer, playEnding, seek, position } = useReelPreview(edit, data, images, hit, setError)
  function changePrompt(value: FollowDraft) {
    setPrompt(value)
    setFile(null)
    const last = reelEnd({ ...edit, outro: outro(value, language) }) - 1
    if (ready && (playing || position.current !== last)) seek(last)
  }
  const draftKey = [language, from, Math.min(to, data.finish), quiz ? wordingKey : 'clip'].join('-')
  const generated = quiz?.caption ?? postCaption(hits, language)
  useEffect(() => {
    if (quiz) seek(quiz.freeze, true)
    // Show the freeze as a poster when the quiz timing or language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz])
  const caption = drafts[draftKey] ?? generated
  function updateCaption(text: string) {
    setCopy('')
    setDrafts(old => ({ ...old, [draftKey]: text }))
  }
  async function copyPost() {
    try {
      await navigator.clipboard.writeText(caption)
      setCopy('Copied')
    } catch {
      setCopy('Select the text to copy it manually.')
    }
  }
  const shotNumber = (guess && moment ? moment.index : clip.index) + 1
  const name = 'PadelNachos-P' + clip.point.number + '-shot-' + shotNumber + (quiz ? '-quiz-' + kind + '-' + language : '') + '.mp4'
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
  function change(patch: Partial<Edit>) {
    pause()
    setCopy('')
    if (patch.header) setHeaderChosen(true)
    setEdit(old => ({ ...old, ...patch }))
    setFile(null)
    setError('')
  }
  function choose(m: string) {
    const p = preset(data, clip, m, ending)
    setActive(m)
    change(p)
    seek(p.from)
  }
  function stop() {
    job.current?.abort()
    job.current = null
    setProgress(null)
  }
  async function render() {
    if (!ready || job.current || issue || (guess && !quiz)) return
    const controller = new AbortController()
    job.current = controller
    pause()
    setError('')
    setProgress(0)
    try {
      const verified = await load(url, controller.signal)
      if (JSON.stringify({ ...verified, reviewModel: null }) !== JSON.stringify({ ...data, reviewModel: null }))
        throw Error('The score or framing changed. Reopen this shot.')
      const blob = await encode(video, data, images, edit, controller.signal, setProgress)
      if (!controller.signal.aborted) setFile({ href: URL.createObjectURL(blob), blob })
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Export failed. Try again.')
    } finally {
      if (job.current === controller) {
        job.current = null
        setProgress(null)
      }
    }
  }
  function go(destination: number) {
    if (busy) return
    pause()
    setStep(destination)
    content.current?.scrollTo(0, 0)
    if (destination === 2 && ready) {
      seek(from, true)
      toggle()
    } else if (quiz) seek(quiz.freeze, true)
    else seek(from, true)
  }
  const format = guess ? kind : overlay ? 'sequence' : 'clip'
  const formats = [
    ['clip', 'Match clip'], ['sequence', 'Last 3 shots'], ['shot', 'Next shot'],
    ['player', 'Who hits next?'], ['smash', 'Smash recovery'], ['pressure', 'Pressure point'],
  ] as const
  const canPreview = ready && !issue && (!guess || !!quiz)
  const savedCamera = data.fullCourtOnly ? data.labVision : data
  const videoOptions = (
    <>
      <small>Framing</small>
      <div className={s.options} role="group" aria-label="Framing">
        {(['follow', 'wider', 'full'] as const).map((framing, i) => (
          <button key={framing} {...ghost} aria-pressed={edit.framing === framing}
            data-variant={edit.framing === framing ? 'primary' : 'ghost'}
            onClick={() => change({ framing })}>
            {['Follow ball', 'Wider', 'Full court'][i]}
          </button>
        ))}
      </div>
      {data.fullCourtOnly && data.labVision && edit.framing !== 'full' && (
        <p role="status">Using saved LabVision tracking.</p>
      )}
      {tracking.camera && <p role="status">Tracking the ball from this recording.</p>}
      {data.fullCourtOnly && <p>The separate scoreboard is unavailable for this rally.</p>}
      {savedCamera && edit.framing !== 'full' && savedCamera.gap > 1 && (
        <p role="status">Check the crop. Tracking is uncertain for {savedCamera.gap.toFixed(1)}s.</p>
      )}
      <small>Match info</small>
      <div className={s.options} role="group" aria-label="Match info">
        {(['tournament', 'scoreboard', 'off'] as const).map((header, i) => (
          <button key={header} {...ghost} disabled={data.fullCourtOnly && header === 'scoreboard'} aria-pressed={edit.header === header}
            data-variant={edit.header === header ? 'primary' : 'ghost'}
            onClick={() => change({ header })}>
            {['Tournament', 'Scoreboard', 'Off'][i]}
          </button>
        ))}
      </div>
    </>
  )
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
            if ((!data.fullCourtOnly && (v.videoWidth !== 1920 || v.videoHeight !== 1080)) ||
                !v.videoWidth || !v.videoHeight || v.duration * fps + 1 < high) {
              setError('The recording does not match the camera path.')
              return
            }
            v.currentTime = Math.min(to - 1, sourceFrame(position.current, quiz)) / fps
          }}
          onSeeked={() => setReady(true)}
          onError={() => {
            pause()
            setReady(false)
            setError('Recording unavailable. Reopen the shot to retry.')
          }}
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
          {tracking.blocked && !tracking.failure ? (
            <span className={s.tracking} role="status">
              Tracking ball · {tracking.percent}%
              <progress max={100} value={tracking.percent} />
            </span>
          ) : !videoReady && <span>Loading video…</span>}
          {ready && !playing && !busy && <button className={s.tap} onClick={toggle}>
            <span aria-hidden="true">▶</span> Tap to play
          </button>}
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
            max={end - 1}
            aria-label="Preview position"
            value={frame}
            aria-valuetext={seconds(frame - from) + ' of ' + seconds(end - from)}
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
        <nav className={s.steps} aria-label="Create reel steps">
          {['Moment', 'Style', 'Preview'].map((title, i) => (
            <button key={title} aria-current={step === i ? 'step' : undefined}
              disabled={busy || (i === 2 && !canPreview)} onClick={() => go(i)}>
              <b>{step > i ? '✓' : i + 1}</b>{title}
            </button>
          ))}
        </nav>
        <div className={s.stepBody} ref={content}>
          <div className={s.line}>
            <small>Set {clip.point.set} · Point {clip.point.number} · Shot {shotNumber}</small>
            <small>{seconds(end - from)}</small>
          </div>
          <h3>{step === 1 ? 'Style your reel' : quiz ? quiz.question : clip.name + ' · ' + (labels[clip.shot] ?? clip.shot)}</h3>
          <fieldset disabled={busy} hidden={step !== 0}>
            <div className={s.formatGrid} role="group" aria-label="Reel format">
              {formats.map(([value, name]) => {
                const available = value === 'clip' || value === 'sequence' || all[value].length > 0
                return <button key={value} aria-pressed={format === value} disabled={!available}
                  title={available ? name : 'No matching contact in this rally'}
                  onClick={() => { if (value !== format) selectFormat(value) }}>
                  <i aria-hidden="true" />{name}
                </button>
              })}
            </div>
            {guess && <div className={s.quiz} data-enabled="true">
              {queue && queue.length > 1 && <div className={s.line}>
                <button {...ghost} onClick={() => move(-1)}>Previous</button>
                <small>{question === 'smash' ? 'Smash' : 'Pressure'} mix · {queueIndex + 1}/{queue.length}</small>
                <button {...ghost} onClick={() => move(1)}>Next rally</button>
              </div>}
              {options.length > 0 && <label className={s.contact + ' ' + s.questionType}>
                {kind === 'smash' ? 'Smash to feature' : kind === 'pressure' ? 'Deciding contact' : 'Contact to reveal'}
                <select value={moment?.index ?? ''} onChange={e => {
                  setSelected({ ...selected, [kind]: +e.target.value })
                  pause()
                  setFile(null)
                  setCopy('')
                }}>
                  {!moment && <option value="" disabled>Choose another contact</option>}
                  {[...options].sort((a,b) => a.index - b.index).map(m => (
                    <option key={m.index} value={m.index}>{m.label} · {seconds(m.time - from)}</option>
                  ))}
                </select>
              </label>}
              {quiz && moment && base ? (
                <>
                  <div className={s.evidence}>
                    <strong>Match log</strong> · {moment.proof}
                    {moment.uncertain && <p role="status">Low confidence. Review this touch before exporting.</p>}
                  </div>
                  <div className={s.line}>
                    <button {...ghost} disabled={!ready} onClick={() => seek(quiz.freeze)}>See pause</button>
                    <button {...ghost} disabled={!ready}
                      onClick={playAnswer}>See answer</button>
                  </div>
                  <QuizReview draft={custom ?? base} kind={kind} moment={moment}
                    reset={() => editWording(base)} update={editWording} error={wordingError(quiz)}
                    model={model} reviewUrl={model ? url.replace('/reel?', '/reel/review?') : undefined} />
                </>
              ) : (
                <p role="status">This trim doesn’t show the full answer. Choose another contact or format.
                  {all[kind].length > 0 && <button {...ghost} onClick={() => {
                    setSelected({ ...selected, [kind]: undefined })
                    choose('Full rally')
                  }}>Use full rally</button>}
                </p>
              )}
            </div>}
            {overlay && <p>{hits.length ? 'Player and shot labels follow the rally in the preview and MP4.' : 'No timed shots in this trim.'}</p>}

            {(mixes.smash || mixes.pressure) && <details className={s.more}>
              <summary>Start a mix from this match</summary>
              <div className={s.line}>
                {mixes.smash && <button {...ghost} onClick={() => selectFormat('mix-smash')}>Smash quiz mix</button>}
                {mixes.pressure && <button {...ghost} onClick={() => selectFormat('mix-pressure')}>Pressure quiz mix</button>}
              </div>
            </details>}
            <details className={s.more}>
              <summary>Trim clip · {active}</summary>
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
                seek(f - 1 + (quiz?.hold ?? 0))
              }}
            />
          </div>
          <div className={s.line}>
            <small>{seconds(from - low)}</small>
            <small>Contact {seconds(hit - low)}</small>
            <small>{seconds(to - low)}</small>
          </div>
            </details>
          </fieldset>
          <fieldset disabled={busy} hidden={step !== 1}>
            <strong>Post language</strong>
            <div className={s.options}>
              {(['en','es'] as const).map(lang => (
                <button {...ghost} key={lang} aria-pressed={language === lang}
                  data-variant={language === lang ? 'primary' : 'ghost'} onClick={() => {
                    if (lang === language) return
                    setLanguage(lang)
                    setCopy('')
                    pause()
                    if (overlay || quiz || edit.outro || edit.header === 'tournament') setFile(null)
                  }}>{lang === 'es' ? 'Español' : 'English'}</button>
              ))}
            </div>
            {videoOptions}
            {quiz && <>
                  <div className={s.quizOptions}>
                    {kind === 'smash' ? <label>Pause after smash
                      <select value={after} onChange={e => { setAfter(+e.target.value); setFile(null) }}>
                        <option value="0">At contact</option>
                        <option value="3">0.1s after</option>
                        <option value="6">Up to 0.2s after</option>
                      </select>
                    </label> : <label>Freeze up to
                      <select value={lead} onChange={e => { setLead(+e.target.value); setFile(null) }}>
                        <option value="9">0.3s early</option>
                        <option value="18">0.6s early</option>
                        <option value="30">1s early</option>
                      </select>
                    </label>}
                    <label>Think time
                      <select value={delay} onChange={e => { setDelay(+e.target.value); setFile(null) }}>
                        {[2,3,5].map(n => <option key={n} value={n}>{n} seconds</option>)}
                      </select>
                    </label>
                  </div>
                  <small>Pause at {seconds(quiz.freeze - from)} · Reveal at {seconds(quiz.contact + quiz.hold - from)}</small>
            </>}
          {to > data.finish && (
            <label className={s.questionType}>After the point
              <select aria-label="After the point" value={to - data.finish} onChange={e => {
                const frames = +e.target.value
                setEnding(frames)
                change({ to: data.finish + frames })
                if (!quiz) seek(from, true)
              }}>
                {[...new Set([45, 2 * fps, defaultEnding, 4 * fps, to - data.finish, high - data.finish])]
                  .filter(n => n <= high - data.finish).sort((a,b) => a - b).map(n =>
                    <option key={n} value={n}>{Number((n / fps).toFixed(2))}s{n === defaultEnding ? ' · Standard' : ''}</option>)}
              </select>
            </label>
          )}
          <div className={s.ending}>
            <div className={s.signOff}>
              <strong>Reel footer</strong>
              <button {...ghost} aria-label="Reset ending"
                disabled={prompt.brand === defaultFollow.brand && prompt.duration === defaultFollow.duration &&
                  prompt.handle === defaultFollow.handle && !message}
                onClick={() => changePrompt({ ...defaultFollow, messages: { ...prompt.messages, [language]: '' } })}>
                Reset
              </button>
              {edit.outro && <button {...ghost} disabled={!ready || handleIssue} onClick={playEnding}>See ending</button>}
            </div>
            <div className={s.brandOptions} role="group" aria-label="Ending branding">
              {branding.map(([brand, label]) => (
                <button {...ghost} key={brand} aria-pressed={prompt.brand === brand}
                  data-variant={prompt.brand === brand ? 'primary' : 'ghost'}
                  onClick={() => changePrompt({ ...prompt, brand })}>{label}</button>
              ))}
            </div>
            {edit.outro && <div className={s.endingFields}>
              <div className={s.duration}>
                <strong>Outro duration</strong>
                <div className={s.options} role="group" aria-label="Outro duration">
                  {durations.map(duration => (
                    <button {...ghost} key={duration} aria-pressed={duration === prompt.duration}
                      data-variant={prompt.duration === duration ? 'primary' : 'ghost'}
                      onClick={() => changePrompt({ ...prompt, duration })}>{duration}s</button>
                  ))}
                </div>
              </div>
              {showHandle && <label>Instagram handle
                <input type="text" value={prompt.handle} autoCapitalize="none" spellCheck={false} autoComplete="off"
                  placeholder="@username" aria-invalid={handleIssue}
                  onFocus={e => { if (ready) seek(end - 1); e.target.select() }}
                  onBlur={() => { if (handle && handle !== prompt.handle) changePrompt({ ...prompt, handle }) }}
                  onChange={e => changePrompt({ ...prompt, handle: e.target.value })} />
              </label>}
              <label>
                <span className={s.line}>Ending message <small>{message.length} / 44</small></span>
                <input type="text" aria-label="Ending message" value={message} lang={language} maxLength={44}
                  placeholder={defaultMessage(language)}
                  onFocus={() => { if (ready) seek(end - 1) }}
                  onChange={e => changePrompt({ ...prompt, messages: { ...prompt.messages, [language]: e.target.value } })} />
              </label>
              <small>Holds the last frame for {prompt.duration}s. Leave blank for the default message.</small>
            </div>}
          </div>
          <label>
            Match audio
            <input
              type="checkbox"
              checked={edit.audio}
              onChange={() => {
                change({ audio: !edit.audio })
              }}
            />
          </label>
          </fieldset>
          <fieldset disabled={busy} hidden={step !== 2}>
            <div className={s.previewTools}>
              <button {...ghost} onClick={() => go(2)}>↻ Replay</button>
              {edit.outro && <button {...ghost} onClick={playEnding}>See ending</button>}
              {quiz && <>
                <button {...ghost} onClick={() => seek(quiz.freeze)}>See pause</button>
                <button {...ghost} onClick={playAnswer}>See answer</button>
              </>}
            </div>
            <div className={s.postHeading}>
              <strong>Post caption</strong>
              <button {...ghost} disabled={caption === generated} onClick={() => updateCaption(generated)}>Reset</button>
            </div>
            <textarea className={s.postText} lang={language} aria-label="Post caption"
              placeholder={language === 'es' ? 'Escribe tu texto…' : 'Write your caption…'}
              maxLength={2200} value={caption} onChange={event => updateCaption(event.target.value)} />
            <div className={s.line}>
              <small role="status">{copy || caption.length + ' / 2200'}</small>
              <button {...ghost} disabled={!caption.trim()} onClick={copyPost}>Copy caption</button>
            </div>
          </fieldset>
        </div>
        <div className={s.actions}>
          {tracking.failure && <>
            <p role="alert">{tracking.failure}</p>
            <div className={s.line}>
              {!(data.fullCourtOnly && data.trackingUnavailable) && (
                <button {...ghost} onClick={tracking.retry}>Retry tracking</button>
              )}
              <button {...ghost} onClick={() => change({ framing: 'full' })}>Use full court</button>
            </div>
          </>}
          {issue && <p role="alert">{issue}</p>}
          {error && <p role="alert">{error}</p>}
          {step !== 2 ? (
            <div className={s.next}>
              {step === 1 && <button {...ghost} onClick={() => go(0)}>Back</button>}
              {step === 0 && <button {...ghost} disabled={!canPreview} onClick={() => go(2)}>▶ Preview</button>}
              <button {...primary} disabled={step === 1 && !canPreview} onClick={() => go(step + 1)}>
                {step === 0 ? 'Next · Style →' : '▶ Preview reel'}
              </button>
            </div>
          ) : <>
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
                <small>{(file.blob.size / 1e6).toFixed(1)} MB</small>
              </div>
              <a {...primary} href={file.href} download={name}>
                Save MP4
              </a>
            </>
          ) : (
            <>
              <small>{seconds(end - from)} · 1080 × 1920 · 30 fps</small>
              <button {...primary} disabled={!ready || !!issue || (guess && !quiz)} onClick={render}>
                Export MP4
              </button>
            </>
          )}
          </>}
        </div>
      </div>
    </div>
  )
}
