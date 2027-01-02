import { useEffect, useMemo, useRef, useState } from 'react'
import type { Entry, Point } from './catalog'
import { reelIdeas, type Idea } from './reel-ideas'
import type { Language } from './reel-tactics'
import s from './explorer.module.css'

export function ReelIdeas({ canReview, entry, point, choose, pause }: {
  canReview: boolean; entry: Entry; point: Point; choose: (idea: Idea, language: Language) => void; pause: () => void
}) {
  const [language, setLanguage] = useState<Language>('en')
  const ideas = useMemo(() => reelIdeas(point, entry.players, language), [point, entry, language])
  const [pending, setPending] = useState(false)
  const [info, setInfo] = useState('')
  const [top, setTop] = useState<string>()
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const es = language === 'es'
  async function recommend() {
    if (pending) return
    pause()
    const control = new AbortController()
    request.current = control
    setPending(true)
    setInfo('')
    try {
      const params = new URLSearchParams({ match: entry.id, video: entry.video, revision: String(entry.revision),
        point: String(point.number), rally: point.id })
      const res = await fetch('/scouting/shot-explorer/reel/review?' + params, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'ideas', language }), signal: control.signal,
      })
      if (res.status === 503 || res.status === 403) {
        setInfo('AI review is unavailable. You can still use the match log ideas.')
        return
      }
      const data = await res.json()
      if (!res.ok || !ideas.some(i => i.kind === data.pick)) throw Error()
      setTop(data.pick)
      setInfo(data.reason)
    } catch {
      if (!control.signal.aborted) setInfo('AI is unavailable. The match log ideas are ready to use.')
    } finally {
      if (!control.signal.aborted) setPending(false)
    }
  }
  if (!ideas.length) return null
  return <section className={s.ideas} aria-label="Reel ideas">
    <header>
      <strong>Reel ideas</strong>
      <small>From this rally</small>
      <button type="button" disabled={pending} aria-label="Switch idea language"
        onClick={() => { setLanguage(es ? 'en' : 'es'); setInfo(''); setTop(undefined) }}>
        {es ? 'Español → EN' : 'English → ES'}
      </button>
      {canReview && ideas.length > 1 && <details>
        <summary>AI pick</summary>
        <div>Ask the configured OpenAI model to compare these angles using player surnames, score and touches. No video is sent.
          <button type="button" disabled={pending} onClick={recommend}>{pending ? 'Reviewing…' : 'Recommend an angle'}</button>
        </div>
      </details>}
    </header>
    {info && <p role="status">{info}</p>}
    <div>{ideas.map(idea => <button key={idea.kind} type="button" data-picked={top === idea.kind}
      onClick={() => { pause(); choose(idea, language) }}>
      <span>{top === idea.kind && '★ '}{idea.title} · #{idea.index + 1}</span>
      <strong>{idea.question} <i aria-hidden="true">↗</i></strong>
    </button>)}</div>
  </section>
}
