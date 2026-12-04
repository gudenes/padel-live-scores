'use client'

import {useCallback, useEffect, useMemo, useRef, useState, type RefObject} from 'react'
import {AI_REVIEW_LIMITS, AI_REVIEW_PROMPT_VERSION, type AIReview, type AIReviewResult} from '@/lib/lab-vision/ai-review-types'
import {captureReviewFrames} from '@/lib/lab-vision/capture-review-frames'
import {getShotDefinition, taxonomyVersion} from '@/lib/lab-vision/shot-taxonomy'
import {trainingClass, type Sample} from '@/lib/lab-vision/training'
import PlayerBox from './PlayerBox'
import QuickShotReview from './QuickShotReview'
import './ai-review.css'

const endpoint = '/api/internal/lab-vision/ai-review'
type QueueResponse = {reviews: AIReview[]; configured: boolean; configurationMessage?: string; model: string; nextCursor?: string | null; truncated?: boolean}
type SkippedReview = {annotationId: string; reason: string}
type MutationResponse = {added?: number; skipped?: SkippedReview[]}
type Decision = 'accept' | 'reject' | 'needs_review'
const clock = (time: number) => `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, '0')}`
const words = (value: string) => value.replaceAll('_', ' ')
const decisionLabels: Record<Decision, string> = {accept: 'Finding accepted', reject: 'Finding rejected', needs_review: 'Needs another review'}
const currentRubric = (review: AIReview) => review.promptVersion === AI_REVIEW_PROMPT_VERSION && review.taxonomyVersion === taxonomyVersion

async function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {cache: 'no-store', signal, ...(body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  } : {})})
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'The review request failed. Retry loading the queue.')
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

export default function AIReviewQueue({snapshot, evaluations}: {snapshot: Sample | undefined; evaluations: Sample[]}) {
  const [data, setData] = useState<QueueResponse | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('')
  const [statusFilter, setStatusFilter] = useState('pending')
  const [issueFilter, setIssueFilter] = useState('all')
  const [classFilter, setClassFilter] = useState('all')
  const [batchFocus, setBatchFocus] = useState('priority')
  const [page, setPage] = useState(0)
  const [notes, setNotes] = useState('')
  const [detailState, setDetailState] = useState<{id: string; value: any} | null>(null)
  const [sourceError, setSourceError] = useState('')
  const [sourceRevision, setSourceRevision] = useState(0)
  const [editing, setEditing] = useState(false)
  const [skipped, setSkipped] = useState<SkippedReview[]>([])
  const operation = useRef<AbortController | null>(null)
  const loadedPages = useRef(1)
  const skippedIds = useRef(new Set<string>())
  const previewVideo = useRef<HTMLVideoElement>(null)
  const snapshotId = snapshot?.id as string | undefined
  const activeSnapshot = useRef(snapshotId)
  activeSnapshot.current = snapshotId

  const reload = useCallback(async (signal?: AbortSignal) => {
    if (!snapshotId) return
    let next = await request<QueueResponse>(`${endpoint}?snapshotId=${encodeURIComponent(snapshotId)}`, undefined, signal)
    const reviews = [...next.reviews]
    for (let page = 1; page < loadedPages.current && next.nextCursor; page++) {
      next = await request<QueueResponse>(`${endpoint}?snapshotId=${encodeURIComponent(snapshotId)}&after=${encodeURIComponent(next.nextCursor)}`, undefined, signal)
      reviews.push(...next.reviews)
    }
    next = {...next, reviews}
    if (activeSnapshot.current === snapshotId && !signal?.aborted) setData(next)
  }, [snapshotId])

  useEffect(() => {
    const controller = new AbortController()
    loadedPages.current = 1
    skippedIds.current = new Set()
    setSkipped([])
    setData(null); setSelectedId(''); setError(''); setNotice(''); setPage(0); setEditing(false)
    setClassFilter('all'); setIssueFilter('all'); setStatusFilter('pending')
    if (snapshotId) void reload(controller.signal).catch(error => {if (!controller.signal.aborted) setError(error.message)})
    return () => {controller.abort(); operation.current?.abort()}
  }, [snapshotId, reload])

  useEffect(() => {
    if (!data?.reviews.some(review => review.status === 'running')) return
    const controller = new AbortController()
    const timer = setInterval(() => {if (document.visibilityState === 'visible') void reload(controller.signal).catch(() => {})}, 5000)
    return () => {clearInterval(timer); controller.abort()}
  }, [data?.reviews, reload])

  const reviews = data?.reviews ?? []
  const visible = reviews.filter(review => {
    if (classFilter !== 'all' && review.sample.shot !== classFilter) return false
    if (statusFilter === 'pending' && review.decision && review.decision !== 'needs_review') return false
    if (['queued', 'running', 'failed', 'complete'].includes(statusFilter) && review.status !== statusFilter) return false
    if (statusFilter === 'decided' && (!review.decision || review.decision === 'needs_review')) return false
    if (issueFilter === 'box' && (!review.result || review.result.box.verdict === 'correct')) return false
    if (issueFilter === 'shot' && (!review.result || review.result.shot.verdict === 'supported')) return false
    if (issueFilter === 'timing' && (!review.result || review.result.timing.verdict === 'supported')) return false
    if (issueFilter === 'uncertain' && ![review.result?.box.verdict, review.result?.shot.verdict, review.result?.timing.verdict].includes('uncertain')) return false
    return true
  })
  const selected = visible.find(review => review.id === selectedId) ?? visible[0]
  const detail = detailState && selected && detailState.id === selected.id ? detailState.value : null
  const classes = [...new Set<string>((snapshot?.samples ?? []).map((sample: Sample) => sample.shot as string))].sort()
  const latestEvaluation = evaluations.filter(evaluation => evaluation.snapshotId === snapshotId).at(-1)
  const disagreements = useMemo(() => new Set<string>((latestEvaluation?.results ?? []).filter((row: Sample) => !row.correct).map((row: Sample) => row.annotationId)), [latestEvaluation])
  const prediction = latestEvaluation?.results?.find((row: Sample) => row.annotationId === selected?.annotationId)
  const definition = getShotDefinition(selected?.result?.shot.suggestedLabel ?? selected?.sample.shot)
  const pageSize = 10
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1))
  const staleRunning = selected?.status === 'running' && Date.now() - Date.parse(selected.updatedAt) > AI_REVIEW_LIMITS.leaseMs
  const canRun = selected && currentRubric(selected) && (selected.status === 'queued' || selected.status === 'failed' || staleRunning) && selected.attempts < AI_REVIEW_LIMITS.maxAttempts

  useEffect(() => {setPage(0)}, [statusFilter, issueFilter, classFilter])
  useEffect(() => {setNotes(selected?.decisionNotes ?? ''); setEditing(false)}, [selected?.id, selected?.decisionAt])
  useEffect(() => {
    setDetailState(null); setSourceError('')
    if (!selected) return
    const controller = new AbortController()
    void request<any>(`/api/internal/lab-vision/workspace?job=${encodeURIComponent(selected.sample.jobId)}`, undefined, controller.signal).then(value => {
      if (value.source?.jobId !== selected.sample.jobId || value.source?.videoId !== selected.sample.videoId) throw Error('The loaded source does not match this saved review.')
      if (!controller.signal.aborted) setDetailState({id: selected.id, value})
    }).catch(error => {if (!controller.signal.aborted) setSourceError(error.message)})
    return () => controller.abort()
  }, [selected?.id, selected?.sample.jobId, selected?.sample.videoId, sourceRevision])

  async function mutate(body: unknown, success: string) {
    if (busy) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await request<MutationResponse>(endpoint, body, controller.signal)
      await reload(controller.signal)
      if (!controller.signal.aborted) recordMutation(result, success)
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {if (operation.current === controller) {operation.current = null; setBusy(false); setPhase('')}}
  }

  function recordMutation(result: MutationResponse, success: string) {
    if (result.skipped) {
      setSkipped(result.skipped)
      result.skipped.forEach(row => skippedIds.current.add(row.annotationId))
    }
    setNotice(typeof result.added === 'number'
      ? `${result.added} example${result.added === 1 ? '' : 's'} added to the queue.${result.skipped?.length ? ` ${result.skipped.length} skipped because the saved source needs correction.` : result.added === 0 ? ' No new examples were available in this selection.' : ''} No AI model was called.`
      : success)
  }

  async function enqueue() {
    if (!snapshotId || !snapshot || !data || busy) return
    const explicit = batchFocus !== 'priority' || classFilter !== 'all'
    if (!explicit) {void mutate({action:'enqueue',snapshotId}, 'Queue updated. AI runs only when you request a review.'); return}
    const controller = new AbortController()
    operation.current = controller
    setBusy(true); setError(''); setNotice('')
    try {
      // Scan remaining pages before choosing explicit IDs, so a partially loaded queue cannot
      // repeatedly submit the same first batch and starve later examples of the selected class.
      let next = data
      const all = [...data.reviews]
      let pages = loadedPages.current
      while (next.nextCursor) {
        next = await request<QueueResponse>(`${endpoint}?snapshotId=${encodeURIComponent(snapshotId)}&after=${encodeURIComponent(next.nextCursor)}`, undefined, controller.signal)
        all.push(...next.reviews); pages += 1
      }
      if (controller.signal.aborted || activeSnapshot.current !== snapshotId) return
      loadedPages.current = pages
      setData({...next,reviews:all})
      const queued = new Set(all.filter(currentRubric).map(review => review.annotationId))
      const annotationIds = (snapshot.samples as Sample[]).filter(sample => !queued.has(sample.id) && !skippedIds.current.has(sample.id) && (classFilter === 'all' || sample.shot === classFilter) && (batchFocus !== 'disagreements' || disagreements.has(sample.id))).slice(0, AI_REVIEW_LIMITS.maxBatch).map(sample => sample.id)
      if (!annotationIds.length) {setNotice('No new examples match this selection. Already queued and previously skipped sources are excluded. Change the class or batch focus.'); return}
      const result = await request<MutationResponse>(endpoint, {action:'enqueue',snapshotId,annotationIds}, controller.signal)
      await reload(controller.signal)
      if (!controller.signal.aborted) recordMutation(result, 'Queue updated.')
    } catch (error) {if (!controller.signal.aborted) setError((error as Error).message)}
    finally {if (operation.current === controller) {operation.current = null; setBusy(false)}}
  }

  async function loadMore() {
    if (!snapshotId || !data?.nextCursor || busy) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true); setError('')
    try {
      const next = await request<QueueResponse>(`${endpoint}?snapshotId=${encodeURIComponent(snapshotId)}&after=${encodeURIComponent(data.nextCursor)}`, undefined, controller.signal)
      if (!controller.signal.aborted && activeSnapshot.current === snapshotId) {
        loadedPages.current += 1
        setData(current => ({...next, reviews: [...(current?.reviews ?? []), ...next.reviews.filter(row => !current?.reviews.some(existing => existing.id === row.id))]}))
      }
    } catch (error) {if (!controller.signal.aborted) setError((error as Error).message)}
    finally {if (operation.current === controller) {operation.current = null; setBusy(false)}}
  }

  async function evaluate() {
    if (!selected || !detail?.video?.url || busy) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(true); setError(''); setNotice(''); setPhase('Capturing source frames…')
    let submitted = false
    try {
      const frames = await captureReviewFrames(detail.video.url, selected.evidenceTimes, {
        signal: controller.signal,
        onProgress: (done, total) => setPhase(`Capturing source frames · ${done} / ${total}`),
      })
      setPhase('AI is reviewing the box and shot class…')
      submitted = true
      await request(endpoint, {action: 'evaluate', reviewId: selected.id, frames, retry: selected.status !== 'queued'}, controller.signal)
      await reload(controller.signal)
      if (!controller.signal.aborted) setNotice('AI findings saved. Compare the evidence before accepting a finding or editing a label.')
    } catch (error) {
      if (!controller.signal.aborted) {setError((error as Error).message); await reload(controller.signal).catch(() => {})}
      else if (activeSnapshot.current === snapshotId) setNotice(submitted ? 'Stopped waiting. The submitted review may still finish; refresh the queue to check.' : 'Frame capture cancelled. No review was requested.')
    } finally {if (operation.current === controller) {operation.current = null; setBusy(false); setPhase('')}}
  }

  function seekEvidence(time: number) {
    const video = previewVideo.current
    if (video && selected) {video.pause(); video.currentTime = Math.max(selected.sample.start, Math.min(selected.sample.end, time))}
  }

  if (!snapshot) return <section className="lv-card lvt-section"><h3>Choose a dataset to review</h3><p>Save a review collection or select a training snapshot. AI findings stay attached to that frozen version.</p></section>

  return <section className="lva-review" aria-label="AI box and shot review queue">
    <div className="lvt-title"><div><h3>Review boxes and shot classes</h3><p>Use visual evidence to question a label, verify its definition and find box problems.</p></div><span className="lv-badge">{snapshot.name}</span></div>
    <p className="lv-note">AI findings are suggestions. Accepting a finding records your assessment; changing a label requires the annotation editor. Frozen snapshots remain unchanged.</p>
    {error && <p className="lv-alert" role="alert">{error}</p>}{notice && <p className="lvt-success" role="status">{notice}</p>}
    {skipped.length > 0 && <details className="lv-note" open><summary>{skipped.length} examples were not queued</summary><ul>{skipped.slice(0,20).map(row => {
      const sample = (snapshot.samples as Sample[]).find(sample => sample.id === row.annotationId)
      return <li key={row.annotationId}>{sample ? `${sample.shot} at ${clock(sample.time)}` : 'Saved example'}: {row.reason}</li>
    })}</ul>{skipped.length > 20 && <p>Showing the first 20 reasons.</p>}<p>Correct source annotations, then create a new frozen collection to review the corrected examples.</p></details>}
    {!data ? <section className="lv-card"><p role="status">{error ? 'Review queue unavailable.' : 'Loading the review queue…'}</p>{error && <button className="ui-btn" onClick={() => {setError(''); void reload().catch(error => setError(error.message))}}>Retry queue</button>}</section> : <>
      {!data.configured && <p className="lv-note" role="status">{data.configurationMessage || 'AI review is not configured on this server.'} You can still prepare and inspect the queue.</p>}
      <div className="lvt-stats">{[
        [reviews.filter(review => ['queued', 'failed'].includes(review.status)).length, 'Waiting to run'],
        [reviews.filter(review => review.status === 'complete' && (!review.decision || review.decision === 'needs_review')).length, 'Findings to assess'],
        [reviews.filter(review => review.decision === 'accept' || review.decision === 'reject').length, 'Assessed findings'],
        [disagreements.size, 'Model / label differences'],
      ].map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <div className="lv-card lva-filters">
        <label>Shot class<select value={classFilter} disabled={busy} onChange={event => setClassFilter(event.target.value)}><option value="all">All detailed classes</option>{classes.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Batch focus<select value={batchFocus} disabled={busy} onChange={event => setBatchFocus(event.target.value)}><option value="priority">Prioritised examples</option><option value="disagreements" disabled={!disagreements.size}>Model / label differences</option></select></label>
        <button className="ui-btn" data-variant="primary" disabled={busy} onClick={() => void enqueue()}>Queue up to {AI_REVIEW_LIMITS.maxBatch} examples</button>
        <button className="ui-btn" disabled={busy} onClick={() => {setError(''); void reload().catch(error => setError(error.message))}}>Refresh queue</button>
        <small>Adding examples does not call an AI model. Detailed class labels stay separate from the classifier’s broader training mapping.</small>
      </div>
      <div className="lva-columns lvt-section">
        <aside className="lv-card lva-queue"><h3>Review queue</h3><div className="lva-queue-filters">
          <label>Status<select value={statusFilter} disabled={busy} onChange={event => setStatusFilter(event.target.value)}><option value="pending">Needs attention</option><option value="all">All statuses</option><option value="queued">Queued</option><option value="running">Running</option><option value="complete">AI complete</option><option value="failed">Failed</option><option value="decided">Assessed</option></select></label>
          <label>Issue<select value={issueFilter} disabled={busy} onChange={event => setIssueFilter(event.target.value)}><option value="all">All issues</option><option value="shot">Shot class</option><option value="box">Hitter box</option><option value="timing">Contact timing</option><option value="uncertain">Uncertain evidence</option></select></label>
        </div><p role="status">{visible.length} matching examples{data.nextCursor ? ` in ${reviews.length} loaded reviews` : ''}</p>
          <div className="lva-items">{visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(review => <button key={review.id} className="ui-btn lva-item" data-variant={selected?.id === review.id ? 'primary' : 'default'} aria-pressed={selected?.id === review.id} disabled={busy} onClick={() => setSelectedId(review.id)}><strong>{review.sample.shot} · {clock(review.sample.time)}</strong><span>{review.sample.player || 'Unknown hitter'} · {review.split}</span><small>{!currentRubric(review) ? 'Earlier rubric · ' : ''}{review.decision ? decisionLabels[review.decision] : words(review.status)}{review.result ? ` · ${review.result.priority} priority` : ''}</small></button>)}</div>
          {!visible.length && <p className="lv-note">{reviews.length ? 'No examples match these filters.' : 'Add examples from the selected snapshot to begin.'}</p>}
          {visible.length > pageSize && <div className="lv-controls"><button className="ui-btn" disabled={busy || currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage + 1} / {Math.ceil(visible.length / pageSize)}</span><button className="ui-btn" disabled={busy || (currentPage + 1) * pageSize >= visible.length} onClick={() => setPage(currentPage + 1)}>Next</button></div>}
          {data.nextCursor && <button className="ui-btn" disabled={busy} onClick={() => void loadMore()}>Load more reviews</button>}
        </aside>
        {selected ? <div className="lva-detail">
          <section className="lv-card"><div className="lvt-title"><h3>Inspect the source evidence</h3><span className="lv-badge">{words(selected.status)}</span></div><p>{selected.priorityReason}</p>
            {!currentRubric(selected) && <p className="lv-note">This finding uses an earlier review rubric. Its evidence is preserved. <button className="ui-btn" disabled={busy} onClick={() => void mutate({action: 'enqueue', snapshotId, annotationIds: [selected.annotationId]}, 'Queued this example with the current review rubric.')}>Queue with current rubric</button></p>}
            {selected.split === 'test' && <p className="lv-note">Held-out test example. Use this review for diagnosis. Do not feed this match into retraining while treating it as an untouched test.</p>}
            <p className="lva-source">{selected.sample.fileName || 'Source video'} · {selected.sample.player || 'Hitter unknown'} · {clock(selected.sample.time)}</p>
            {detail ? <Clip key={selected.id} review={selected} src={detail.video.url} videoRef={previewVideo}/> : <p role="status">{sourceError || 'Loading source video…'}</p>}
            <button className="ui-btn" disabled={busy} onClick={() => setSourceRevision(value => value + 1)}>Refresh source access</button>
            <div className="lvt-verdict"><div><small>Saved detailed label</small><b>{selected.sample.shot}</b><small>{snapshot.classMapping === 'review-taxonomy-v1' ? 'Detailed review class; no training mapping assigned' : `Training class: ${trainingClass(selected.sample.shot, snapshot.classMapping)}`}</small></div><div><small>AI suggested label</small><b>{selected.result?.shot.suggestedLabel || (selected.result ? 'No class proposed' : 'Awaiting review')}</b>{selected.result && <small>{words(selected.result.shot.verdict)}</small>}</div></div>
            {prediction && <p>Classifier prediction: <b>{prediction.predicted}</b>{Number.isFinite(prediction.confidence) ? ` · ${Math.round(prediction.confidence * 100)}% model confidence` : ''}. Compared against <b>{prediction.actual}</b> in this evaluation.</p>}
            {definition && <details className="lva-rubric"><summary>Draft class definition · {definition.name}</summary><p>Review rubric awaiting human validation. Ambiguous evidence should remain uncertain.</p><p><b>Family:</b> {definition.family}</p><p>{definition.definition}</p><p><b>Distinguish from:</b> {definition.distinguishFrom}</p><p><b>Evidence needed:</b> {definition.evidence}</p></details>}
            <div className="lv-controls lvt-section"><button className="ui-btn" data-variant="primary" disabled={busy || !canRun || !data.configured || !detail} onClick={() => void evaluate()}>{busy && phase ? phase : selected.status === 'failed' || staleRunning ? 'Retry AI review' : 'Review boxes & class with AI'}</button>
              {busy && phase.startsWith('Capturing') && <button className="ui-btn" onClick={() => operation.current?.abort()}>Cancel capture</button>}</div>
            {phase && <p role="status" aria-live="polite">{phase}</p>}
            <p className="lvt-footnote">Sends five nearby frames to {data.model || 'the configured AI model'} for one review. API usage is billed to the configured account. Frames are sampled from this video; hidden or ambiguous evidence can remain uncertain.</p>
            {selected.error && <p role="alert">{selected.error}</p>}
            {selected.attempts >= AI_REVIEW_LIMITS.maxAttempts && selected.status === 'failed' && <p className="lv-note">This example reached the retry limit. Inspect the error before creating a new review collection.</p>}
          </section>
          {selected.result && <section className="lv-card"><div className="lvt-title"><h3>AI findings</h3><span className="lv-badge">{selected.result.priority} priority</span></div><p>{selected.result.summary}</p>
            <Finding title="Shot classification" finding={selected.result.shot} onSeek={seekEvidence}/><Finding title="Hitter box" finding={selected.result.box} onSeek={seekEvidence}/><Finding title="Contact timing" finding={selected.result.timing} onSeek={seekEvidence}/>
            <label className="lva-notes">Your assessment<textarea rows={3} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="What did you confirm in the clip?" disabled={busy}/></label>
            <div className="lv-controls">{([['accept', 'Accept finding'], ['reject', 'Reject finding'], ['needs_review', 'Needs another review']] as const).map(([decision, label]) => <button key={decision} className="ui-btn" data-variant={selected.decision === decision ? 'primary' : 'default'} disabled={busy} onClick={() => void mutate({action: 'adjudicate', reviewId: selected.id, decision, notes}, `${decisionLabels[decision]}. The saved label and dataset snapshot are unchanged.`)}>{label}</button>)}</div>
            {selected.decision && <p role="status">{decisionLabels[selected.decision]}{selected.decisionAt ? ` · ${new Date(selected.decisionAt).toLocaleString()}` : ''}</p>}
            <button className="ui-btn" disabled={!detail || busy} onClick={() => {previewVideo.current?.pause(); setEditing(value => !value)}}>{editing ? 'Close annotation editor' : 'Open annotation editor'}</button>
            <p className="lvt-footnote">Correcting a label or box creates a human annotation revision. New training data requires a new snapshot; this reviewed snapshot stays frozen.</p>
            <details><summary>Review provenance</summary><dl className="lva-provenance"><dt>Model</dt><dd>{selected.model}</dd><dt>Rubric</dt><dd>{selected.taxonomyVersion}</dd><dt>Prompt</dt><dd>{selected.promptVersion}</dd><dt>Snapshot</dt><dd>{selected.snapshotSha256}</dd><dt>Evidence</dt><dd>{selected.evidence?.frames.length ?? 0} browser-captured frames; source pixels are not independently verified by the server.</dd></dl></details>
          </section>}
        </div> : <section className="lv-card lvt-empty"><h3>Select an example</h3><p>Review the saved label, player box and nearby video before assessing the AI finding.</p></section>}
      </div>
      {editing && selected && detail && <section className="lv-card lvt-section"><h3>Correct the current annotation</h3><p>The editor opens the latest revision. Its values may differ from the frozen review snapshot.</p><QuickShotReview key={selected.id} jobId={selected.sample.jobId} detail={detail} reviewQueue={[selected.sample]} initialAnnotationId={selected.annotationId} onClose={() => setEditing(false)} onSaved={annotation => {setDetailState(current => current?.id === selected.id ? {id: current.id, value: {...current.value, annotations: [...current.value.annotations, annotation]}} : current); setNotice('Human correction saved as a new annotation revision. The reviewed snapshot is unchanged.')}}/></section>}
    </>}
  </section>
}
