'use client'

import {useCallback, useEffect, useRef, useState, type RefObject} from 'react'
import {AI_REVIEW_LIMITS, AI_REVIEW_PROMPT_VERSION, type AIReview, type AIReviewResult, type AnnotationReviewSummary} from '@/lib/lab-vision/ai-review-types'
import {captureReviewFrames} from '@/lib/lab-vision/capture-review-frames'
import {getShotDefinition, taxonomyVersion} from '@/lib/lab-vision/shot-taxonomy'
import PlayerBox from './PlayerBox'
import QuickShotReview from './QuickShotReview'
import './training.css'
import './ai-review.css'

const endpoint = '/api/internal/lab-vision/ai-review'
type QueueResponse = {reviews: AIReview[]; configured: boolean; configurationMessage?: string; model: string; nextCursor?: string | null; annotations: AnnotationReviewSummary}
type SkippedReview = {annotationId: string; reason: string}
type BatchResponse = {batch: AIReview[]; added: number; skipped: SkippedReview[]}
type Decision = 'accept' | 'reject' | 'needs_review'
const clock = (time: number) => `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, '0')}`
const words = (value: string) => value.replaceAll('_', ' ')
const decisionLabels: Record<Decision, string> = {accept: 'Finding accepted', reject: 'Finding rejected', needs_review: 'Needs another review'}
const currentRubric = (review: AIReview) => !review.obsolete && review.promptVersion === AI_REVIEW_PROMPT_VERSION && review.taxonomyVersion === taxonomyVersion

class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly review?: AIReview) {super(message)}
}

async function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {cache: 'no-store', signal, ...(body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  } : {})})
  let data
  try {data = await response.json()}
  catch (error) {
    if (signal?.aborted) throw error
    throw new RequestError(`The review server returned an unreadable response (HTTP ${response.status}). Refresh reviews to check whether the request completed before retrying.`, response.status)
  }
  if (!response.ok) throw new RequestError(data?.error || `The review request failed (HTTP ${response.status}). Refresh reviews before retrying.`, response.status, data?.review)
  return data
}

function Clip({review, src, videoRef}: {review: AIReview; src: string; videoRef: RefObject<HTMLVideoElement | null>}) {
  const sample = review.sample
  const [ready, setReady] = useState(false)
  const [time, setTime] = useState(sample.time)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const atContact = !playing && Math.abs(time - sample.time) < .05
  const seek = (value: number) => {
    const video = videoRef.current
    if (video) {video.pause(); video.currentTime = Math.max(sample.start, Math.min(sample.end, value)); setTime(video.currentTime)}
  }
  async function play() {
    const video = videoRef.current
    if (!video) return
    if (playing) {video.pause(); return}
    video.currentTime = sample.start
    try {await video.play()} catch {setError('Playback did not start. Press Play again.')}
  }
  return <div className="lvt-prediction-clip">
    <div className="lvt-shot-heading"><strong>{sample.player || 'Hitter not assigned'}</strong><span>Contact · {clock(sample.time)}</span></div>
    <div className="lv-video-frame">
      <video ref={videoRef} src={src} preload="metadata" playsInline aria-label={`Review source clip: ${sample.shot}, ${sample.player || 'unknown hitter'}`} onLoadedMetadata={event => {
        event.currentTarget.currentTime = sample.time; setTime(sample.time); setReady(true)
      }} onError={() => {setReady(false); setError('Source video unavailable. Refresh source access and try again.')}} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onSeeked={event => setTime(event.currentTarget.currentTime)} onTimeUpdate={event => {
        const video = event.currentTarget
        if (video.currentTime >= sample.end) {video.pause(); if (video.currentTime > sample.end + .05) video.currentTime = sample.end}
        setTime(video.currentTime)
      }}/>
      {ready && atContact && sample.box && <PlayerBox box={sample.box} label={sample.player || 'Unknown hitter'} sourceLabel="saved contact box" enabled={false} onChange={() => {}}/>}
    </div>
    <label className="lva-timeline">Source clip · {clock(sample.start)}–{clock(sample.end)}
      <input aria-label="AI review clip timeline" type="range" min={sample.start} max={sample.end} step={1 / 30} value={Math.max(sample.start, Math.min(sample.end, time))} disabled={!ready} onChange={event => seek(Number(event.target.value))}/>
    </label>
    <div className="lv-controls"><button className="ui-btn" disabled={!ready} onClick={() => void play()}>{playing ? 'Pause' : 'Play clip'}</button><button className="ui-btn" disabled={!ready} onClick={() => seek(sample.time)}>Contact frame</button><span>{atContact ? 'At contact' : clock(time)}</span></div>
    <p className="lvt-footnote">The saved box is shown only at contact. {sample.box ? 'It is a proposal to inspect, not proof of correct localization.' : 'No hitter box has been saved.'}</p>
    {error && <p role="alert">{error}</p>}
  </div>
}

function Finding({title, finding, onSeek}: {title: string; finding: AIReviewResult['box'] | AIReviewResult['shot'] | AIReviewResult['timing']; onSeek: (time: number) => void}) {
  return <section className="lva-finding"><div className="lvt-title"><h4>{title}</h4><span className="lv-badge">{words(finding.verdict)}</span></div><p>{finding.reason}</p>
    {finding.evidenceTimes.length > 0 && <div className="lv-controls" aria-label={`${title} evidence timestamps`}>{finding.evidenceTimes.map((time, index) => <button className="ui-btn" key={`${time}-${index}`} onClick={() => onSeek(time)}>View {clock(time)}</button>)}</div>}
  </section>
}

async function sourceFor(review: AIReview, signal?: AbortSignal) {
  const detail = await request<any>(`/api/internal/lab-vision/workspace?job=${encodeURIComponent(review.sample.jobId)}`, undefined, signal)
  if (detail.source?.jobId !== review.sample.jobId || detail.source?.videoId !== review.sample.videoId) {
    throw Error('The loaded source does not match this saved review.')
  }
  if (!detail.video?.url) throw Error('Source video access is unavailable. Refresh source access and try again.')
  return detail
}

export default function AIReviewQueue() {
  const [data, setData] = useState<QueueResponse | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('')
  const [statusFilter, setStatusFilter] = useState('pending')
  const [issueFilter, setIssueFilter] = useState('all')
  const [classFilter, setClassFilter] = useState('all')
  const [page, setPage] = useState(0)
  const [notes, setNotes] = useState('')
  const [detailState, setDetailState] = useState<{id: string; value: any} | null>(null)
  const [sourceError, setSourceError] = useState('')
  const [sourceRevision, setSourceRevision] = useState(0)
  const [editing, setEditing] = useState(false)
  const [skipped, setSkipped] = useState<SkippedReview[]>([])
  const [failures, setFailures] = useState<{id: string; label: string; reason: string}[]>([])
  const operation = useRef<AbortController | null>(null)
  const loadedPages = useRef(1)
  const previewVideo = useRef<HTMLVideoElement>(null)
  const activeClass = useRef(classFilter)
  activeClass.current = classFilter
  const queueUrl = useCallback((after?: string | null) => {
    const params = new URLSearchParams()
    if (classFilter !== 'all') params.set('shot', classFilter)
    if (after) params.set('after', after)
    return `${endpoint}${params.size ? `?${params}` : ''}`
  }, [classFilter])

  const reload = useCallback(async (signal?: AbortSignal) => {
    let next = await request<QueueResponse>(queueUrl(), undefined, signal)
    const reviews = [...next.reviews]
    for (let page = 1; page < loadedPages.current && next.nextCursor; page++) {
      next = await request<QueueResponse>(queueUrl(next.nextCursor), undefined, signal)
      reviews.push(...next.reviews)
    }
    if (activeClass.current === classFilter && !signal?.aborted) setData({...next, reviews})
  }, [classFilter, queueUrl])

  useEffect(() => {
    const controller = new AbortController()
    loadedPages.current = 1
    setData(null); setSelectedId(''); setError(''); setNotice(''); setPage(0); setEditing(false)
    setSkipped([]); setFailures([])
    void reload(controller.signal).catch(error => {if (!controller.signal.aborted) setError(error.message)})
    return () => {controller.abort(); operation.current?.abort()}
  }, [reload])

  useEffect(() => {
    if (!data?.reviews.some(review => review.status === 'running') || busy) return
    const controller = new AbortController()
    const timer = setInterval(() => {if (document.visibilityState === 'visible') void reload(controller.signal).catch(() => {})}, 5000)
    return () => {clearInterval(timer); controller.abort()}
  }, [data?.reviews, busy, reload])

  const reviews = data?.reviews ?? []
  const visible = reviews.filter(review => {
    if (statusFilter === 'pending' && (review.superseded || !currentRubric(review) || (review.decision && review.decision !== 'needs_review'))) return false
    if (['queued', 'running', 'failed', 'complete'].includes(statusFilter) && (review.status !== statusFilter || review.superseded || !currentRubric(review))) return false
    if (statusFilter === 'history' && !review.superseded && currentRubric(review)) return false
    if (statusFilter === 'decided' && (!review.decision || review.decision === 'needs_review')) return false
    if (issueFilter === 'box' && (!review.result || review.result.box.verdict === 'correct')) return false
    if (issueFilter === 'shot' && (!review.result || review.result.shot.verdict === 'supported')) return false
    if (issueFilter === 'timing' && (!review.result || review.result.timing.verdict === 'supported')) return false
    if (issueFilter === 'uncertain' && ![review.result?.box.verdict, review.result?.shot.verdict, review.result?.timing.verdict].includes('uncertain')) return false
    return true
  })
  const selected = visible.find(review => review.id === selectedId) ?? visible[0]
  const detail = detailState && selected && detailState.id === selected.id ? detailState.value : null
  const definition = getShotDefinition(selected?.result?.shot.suggestedLabel ?? selected?.sample.shot)
  const pageSize = 10
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1))
  const staleRunning = selected?.status === 'running' && Date.now() - Date.parse(selected.updatedAt) > AI_REVIEW_LIMITS.leaseMs
  const canRun = selected && !selected.superseded && currentRubric(selected) && (selected.status === 'queued' || selected.status === 'failed' || staleRunning) && selected.attempts < AI_REVIEW_LIMITS.maxAttempts

  useEffect(() => {setPage(0)}, [statusFilter, issueFilter])
  useEffect(() => {setNotes(selected?.decisionNotes ?? ''); setEditing(false)}, [selected?.id, selected?.decisionAt])
  useEffect(() => {
    setDetailState(null); setSourceError('')
    if (!selected) return
    const controller = new AbortController()
    void sourceFor(selected, controller.signal).then(value => {
      if (!controller.signal.aborted) setDetailState({id: selected.id, value})
    }).catch(error => {if (!controller.signal.aborted) setSourceError(error.message)})
    return () => controller.abort()
  }, [selected?.id, selected?.sample.jobId, selected?.sample.videoId, sourceRevision])

  function begin() {
    if (operation.current) return null
    const controller = new AbortController()
    operation.current = controller
    setBusy(true); setError(''); setNotice('')
    return controller
  }
  function finish(controller: AbortController) {
    if (operation.current === controller) {operation.current = null; setBusy(false); setPhase('')}
  }
  async function assess(decision: Decision) {
    if (!selected) return
    const controller = begin()
    if (!controller) return
    try {
      await request(endpoint, {action:'adjudicate',reviewId:selected.id,decision,notes}, controller.signal)
      await reload(controller.signal)
      if (!controller.signal.aborted) setNotice(`${decisionLabels[decision]}. The saved annotation is unchanged.`)
    } catch (error) {if (!controller.signal.aborted) setError((error as Error).message)}
    finally {finish(controller)}
  }

  async function loadMore() {
    if (!data?.nextCursor) return
    const controller = begin()
    if (!controller) return
    try {
      const next = await request<QueueResponse>(queueUrl(data.nextCursor), undefined, controller.signal)
      if (!controller.signal.aborted) {
        loadedPages.current += 1
        setData(current => ({...next, reviews: [...(current?.reviews ?? []), ...next.reviews.filter(row => !current?.reviews.some(existing => existing.id === row.id))]}))
      }
    } catch (error) {if (!controller.signal.aborted) setError((error as Error).message)}
    finally {finish(controller)}
  }

  async function markCaptureFailed(review: AIReview, error: Error, signal: AbortSignal) {
    if (review.status !== 'queued' || signal.aborted) return
    try {await request(endpoint, {action:'capture-failed',reviewId:review.id,error:error.message.slice(0,500)}, signal)}
    catch (saveError) {
      if (!signal.aborted && !(saveError instanceof RequestError && saveError.status === 409)) {
        setError(`Could not save the capture failure: ${(saveError as Error).message}. Refresh before starting another batch.`)
      }
    }
  }

  async function reviewNext() {
    const controller = begin()
    if (!controller) return
    setSkipped([]); setFailures([]); setPhase('Choosing the next five annotations…')
    let completed = 0, failed = 0, total = 0, skipCount = 0, submitted = false, stopped = ''
    try {
      const batch = await request<BatchResponse>(endpoint, {action:'enqueue',limit:5,...(classFilter !== 'all' ? {shot:classFilter} : {})}, controller.signal)
      total = batch.batch.length; skipCount = batch.skipped.length
      setSkipped(batch.skipped); setStatusFilter('all'); setIssueFilter('all'); setPage(0)
      setData(current => current ? {...current,reviews:[...batch.batch,...current.reviews.filter(row => !batch.batch.some(item => item.id === row.id))]} : current)
      for (const [index, review] of batch.batch.entries()) {
        if (controller.signal.aborted) break
        setSelectedId(review.id)
        submitted = false
        try {
          setPhase(`Review ${index + 1} of ${total} · loading source…`)
          const source = await sourceFor(review, controller.signal)
          const frames = await captureReviewFrames(source.video.url, review.evidenceTimes, {
            signal:controller.signal,
            onProgress:(done, count) => setPhase(`Review ${index + 1} of ${total} · capturing frame ${done} of ${count}`),
          })
          if (controller.signal.aborted) break
          setPhase(`Review ${index + 1} of ${total} · AI is checking the class and box…`)
          submitted = true
          const result = await request<{review:AIReview}>(endpoint, {action:'evaluate',reviewId:review.id,frames}, controller.signal)
          completed += 1; submitted = false
          setData(current => current ? {...current,reviews:current.reviews.map(row => row.id === review.id ? result.review : row)} : current)
        } catch (error) {
          if (controller.signal.aborted) break
          const captureFailed = !submitted
          submitted = false
          if (error instanceof RequestError && error.status === 429) {
            if (error.review?.status === 'failed') {
              failed += 1
              setFailures(current => [...current,{id:review.id,label:`${review.sample.shot} at ${clock(review.sample.time)}`,reason:error.message}])
            }
            stopped = 'Stopped at the AI usage limit. Remaining annotations stay queued.'; break
          }
          if (captureFailed) await markCaptureFailed(review, error as Error, controller.signal)
          failed += 1
          setFailures(current => [...current,{id:review.id,label:`${review.sample.shot} at ${clock(review.sample.time)}`,reason:(error as Error).message}])
        }
      }
      if (controller.signal.aborted) stopped = submitted ? 'Stopped waiting. The submitted review may still finish; refresh to check. Remaining annotations stay queued.' : 'Cancelled. Remaining annotations stay queued.'
      const summary = `${completed} completed · ${failed} failed · ${skipCount} skipped.`
      setNotice(`${summary}${stopped ? ` ${stopped}` : !total && !skipCount ? ' No new or queued annotations match this class. Failed reviews require an explicit retry.' : ''}`)
      if (!controller.signal.aborted) await reload(controller.signal)
    } catch (error) {
      if (controller.signal.aborted) setNotice('Cancelled. Any annotations already queued remain available for the next batch.')
      else setError((error as Error).message)
    } finally {finish(controller)}
  }

  async function evaluate() {
    if (!selected || !detail?.video?.url || !canRun) return
    const controller = begin()
    if (!controller) return
    setPhase('Capturing source frames…')
    let submitted = false
    try {
      const frames = await captureReviewFrames(detail.video.url, selected.evidenceTimes, {
        signal:controller.signal, onProgress:(done,total) => setPhase(`Capturing source frames · ${done} / ${total}`),
      })
      if (controller.signal.aborted) return
      setPhase('AI is reviewing the box and shot class…'); submitted = true
      await request(endpoint, {action:'evaluate',reviewId:selected.id,frames,retry:selected.status !== 'queued'}, controller.signal)
      await reload(controller.signal)
      if (!controller.signal.aborted) setNotice('AI findings saved. Compare the evidence before accepting a finding or editing the annotation.')
    } catch (error) {
      if (!controller.signal.aborted) {
        if (!submitted) await markCaptureFailed(selected, error as Error, controller.signal)
        setError((error as Error).message); await reload(controller.signal).catch(() => {})
      }
      else setNotice(submitted ? 'Stopped waiting. The submitted review may still finish; refresh to check.' : 'Frame capture cancelled. No review was requested.')
    } finally {finish(controller)}
  }

  function seekEvidence(time: number) {
    const video = previewVideo.current
    if (video && selected) {video.pause(); video.currentTime = Math.max(selected.sample.start, Math.min(selected.sample.end, time))}
  }
  function annotationSaved() {
    setEditing(false); setSourceRevision(value => value + 1)
    setStatusFilter('all'); setIssueFilter('all')
    setNotice('Correction saved as a new annotation revision. This earlier review is preserved; Review next 5 can review the corrected annotation.')
    void reload().catch(error => setError(error.message))
  }

  return <section className="lva-review" aria-label="AI annotation review">
    <div className="lvt-title"><div><h3>Review annotations with AI</h3><p>Check whether the shot class, hitter box and contact timing match the video.</p></div><span className="lv-badge">Human review</span></div>
    <p className="lv-note">AI findings are suggestions. Accept a finding to record your assessment; use the annotation editor to correct a class or box.</p>
    {error && <p className="lv-alert" role="alert">{error}</p>}{notice && <p className="lvt-success" role="status">{notice}</p>}
    {skipped.length > 0 && <details className="lv-note" open><summary>{skipped.length} annotations were skipped</summary><ul>{skipped.slice(0,20).map((row,index) => <li key={row.annotationId}>Example {index + 1}: {row.reason}</li>)}</ul>{skipped.length > 20 && <p>Showing the first 20 reasons.</p>}<p>Correct these annotations in the library before reviewing them.</p></details>}
    {failures.length > 0 && <details className="lv-note" open><summary>{failures.length} reviews could not finish</summary><ul>{failures.map(row => <li key={row.id}>{row.label}: {row.reason}</li>)}</ul><p>Failures are not retried within the batch. Inspect the source and retry an individual review when ready.</p></details>}
    {!data ? <section className="lv-card"><p role="status">{error ? 'Review queue unavailable.' : 'Loading annotations…'}</p>{error && <button className="ui-btn" onClick={() => {setError(''); void reload().catch(error => setError(error.message))}}>Retry queue</button>}</section> : <>
      {!data.configured && <p className="lv-note" role="status">{data.configurationMessage || 'AI review is not configured on this server.'} Existing findings are available to inspect.</p>}
      <div className="lvt-stats">{[
        [data.annotations.total,'Annotations'], [data.annotations.unreviewed,'Not reviewed'], [data.annotations.complete,'AI reviewed'], [data.annotations.failed,'Failed'],
      ].map(([value,label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <div className="lv-card lva-filters">
        <label>Shot class<select value={classFilter} disabled={busy} onChange={event => setClassFilter(event.target.value)}><option value="all">All shot classes</option>{data.annotations.classes.map(({name,count}) => <option key={name} value={name}>{name} ({count})</option>)}</select></label>
        <button className="ui-btn" data-variant="primary" disabled={busy || !data.configured} onClick={() => void reviewNext()}>Review next 5</button>
        <button className="ui-btn" disabled={busy} onClick={() => {setError(''); void reload().catch(error => setError(error.message))}}>Refresh reviews</button>
        <small>Reviews up to five current annotations, one at a time. Sends five nearby frames per annotation to {data.model || 'the configured AI model'}. API usage is billed to the configured account.</small>
        {busy && phase && <div className="lv-controls lva-progress"><span role="status" aria-live="polite">{phase}</span><button className="ui-btn" onClick={() => operation.current?.abort()}>Cancel review</button></div>}
      </div>
      <div className="lva-columns lvt-section">
        <aside className="lv-card lva-queue"><h3>Annotation reviews</h3><details className="lva-filter-details"><summary>Filter findings</summary><div className="lva-queue-filters">
          <label>Status<select value={statusFilter} disabled={busy} onChange={event => setStatusFilter(event.target.value)}><option value="all">All reviews</option><option value="pending">Needs attention</option><option value="queued">Queued</option><option value="running">Running</option><option value="complete">AI complete</option><option value="failed">Failed</option><option value="decided">Assessed</option><option value="history">Earlier revisions</option></select></label>
          <label>Issue<select value={issueFilter} disabled={busy} onChange={event => setIssueFilter(event.target.value)}><option value="all">All issues</option><option value="shot">Shot class</option><option value="box">Hitter box</option><option value="timing">Contact timing</option><option value="uncertain">Uncertain evidence</option></select></label>
        </div></details><p role="status">{visible.length} reviews{data.nextCursor ? ` in ${reviews.length} loaded` : ''}</p>
          <div className="lva-items">{visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(review => <button key={review.id} className="ui-btn lva-item" data-variant={selected?.id === review.id ? 'primary' : 'default'} aria-pressed={selected?.id === review.id} disabled={busy} onClick={() => setSelectedId(review.id)}><strong>{review.sample.shot} · {clock(review.sample.time)}</strong><span>{review.sample.player || 'Unknown hitter'}</span><small>{review.superseded ? 'Earlier annotation revision · ' : !currentRubric(review) ? 'Earlier rubric · ' : ''}{review.decision ? decisionLabels[review.decision] : words(review.status)}{review.result ? ` · ${review.result.priority} priority` : ''}</small></button>)}</div>
          {!visible.length && <p className="lv-note">{reviews.length ? 'No reviews match these filters.' : 'Choose Review next 5 to check annotations from the library.'}</p>}
          {visible.length > pageSize && <div className="lv-controls"><button className="ui-btn" disabled={busy || currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage + 1} / {Math.ceil(visible.length / pageSize)}</span><button className="ui-btn" disabled={busy || (currentPage + 1) * pageSize >= visible.length} onClick={() => setPage(currentPage + 1)}>Next</button></div>}
          {data.nextCursor && <button className="ui-btn" disabled={busy} onClick={() => void loadMore()}>Load more reviews</button>}
        </aside>
        {selected ? <div className="lva-detail">
          <section className="lv-card"><div className="lvt-title"><h3>Inspect the annotation</h3><span className="lv-badge">{words(selected.status)}</span></div>
            {selected.superseded && <p className="lv-note">Earlier annotation revision. This review preserves the original label and box and cannot run again. Review next 5 can check the current annotation.</p>}
            {!currentRubric(selected) && <p className="lv-note">This review uses an earlier class rubric and cannot run again. Review next 5 can check the annotation with the current rubric.</p>}
            <p className="lva-source">{selected.sample.fileName || 'Source video'} · {selected.sample.player || 'Hitter unknown'} · {clock(selected.sample.time)}</p>
            {detail ? <Clip key={selected.id} review={selected} src={detail.video.url} videoRef={previewVideo}/> : <p role="status">{sourceError || 'Loading source video…'}</p>}
            <button className="ui-btn" disabled={busy} onClick={() => setSourceRevision(value => value + 1)}>Refresh source access</button>
            <div className="lvt-verdict"><div><small>Saved shot class</small><b>{selected.sample.shot}</b><small>{selected.superseded ? 'Earlier annotation revision' : words(selected.sourceStatus)}</small></div><div><small>AI suggested class</small><b>{selected.result?.shot.suggestedLabel || (selected.result ? 'No class proposed' : 'Awaiting review')}</b>{selected.result && <small>{words(selected.result.shot.verdict)}</small>}</div></div>
            {definition && <details className="lva-rubric"><summary>Draft class definition · {definition.name}</summary><p>Review rubric awaiting human validation. Ambiguous evidence should remain uncertain.</p><p><b>Family:</b> {definition.family}</p><p>{definition.definition}</p><p><b>Distinguish from:</b> {definition.distinguishFrom}</p><p><b>Evidence needed:</b> {definition.evidence}</p></details>}
            <div className="lv-controls lvt-section">{selected.status !== 'complete' && <button className="ui-btn" data-variant="primary" disabled={busy || !canRun || !data.configured || !detail} onClick={() => void evaluate()}>{selected.status === 'failed' || staleRunning ? 'Retry AI review' : 'Review this annotation'}</button>}
              <button className="ui-btn" disabled={!detail || busy} onClick={() => {previewVideo.current?.pause(); setEditing(value => !value)}}>{editing ? 'Close annotation editor' : 'Open annotation editor'}</button></div>
            {selected.error && <p role="alert">{selected.error}</p>}
            {selected.attempts >= AI_REVIEW_LIMITS.maxAttempts && selected.status === 'failed' && <p className="lv-note">This review reached the retry limit. Inspect the source and error before correcting the annotation.</p>}
          </section>
          {selected.result && <section className="lv-card"><div className="lvt-title"><h3>AI findings</h3><span className="lv-badge">{selected.result.priority} priority</span></div><p>{selected.result.summary}</p>
            <Finding title="Shot classification" finding={selected.result.shot} onSeek={seekEvidence}/><Finding title="Hitter box" finding={selected.result.box} onSeek={seekEvidence}/><Finding title="Contact timing" finding={selected.result.timing} onSeek={seekEvidence}/>
            <label className="lva-notes">Your assessment<textarea rows={3} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="What did you confirm in the clip?" disabled={busy}/></label>
            <div className="lv-controls">{([['accept','Accept finding'],['reject','Reject finding'],['needs_review','Needs another review']] as const).map(([decision,label]) => <button key={decision} className="ui-btn" data-variant={selected.decision === decision ? 'primary' : 'default'} disabled={busy} onClick={() => void assess(decision)}>{label}</button>)}</div>
            {selected.decision && <p role="status">{decisionLabels[selected.decision]}{selected.decisionAt ? ` · ${new Date(selected.decisionAt).toLocaleString()}` : ''}</p>}
            <p className="lvt-footnote">Accepting a finding records your assessment. Only a correction in the annotation editor changes the library label or box.</p>
            <details><summary>Review details</summary><dl className="lva-provenance"><dt>Model</dt><dd>{selected.model}</dd><dt>Rubric</dt><dd>{selected.taxonomyVersion}</dd><dt>Annotation revision</dt><dd>{selected.annotationSha256}</dd><dt>Evidence</dt><dd>{selected.evidence?.frames.length ?? 0} browser-captured frames. Hidden or ambiguous cues can remain uncertain.</dd></dl></details>
          </section>}
        </div> : <section className="lv-card lvt-empty"><h3>Ready to review annotations</h3><p>Start with five annotations, then inspect the suggested classes and boxes alongside the source video.</p></section>}
      </div>
      {editing && selected && detail && <section className="lv-card lvt-section"><h3>Correct the current annotation</h3><p>The editor opens the latest revision. Saving preserves earlier annotations and AI findings.</p><QuickShotReview key={selected.id} jobId={selected.sample.jobId} detail={detail} reviewQueue={[selected.sample]} initialAnnotationId={selected.annotationId} onClose={() => setEditing(false)} onSaved={annotationSaved}/></section>}
    </>}
  </section>
}
