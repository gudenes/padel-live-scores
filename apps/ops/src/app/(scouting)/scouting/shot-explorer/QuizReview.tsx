import { useEffect, useRef, useState } from 'react'
import { type Moment, type Wording } from './quiz-builder'
import type { Question } from './quiz-outcomes'
import s from './reel.module.css'

type Review = { verdict: 'consistent' | 'check' | 'unclear'; reason: string; suggestion: string }
type Props = {
  draft: Wording
  moment: Moment
  update: (w: Wording) => void
  reset: () => void
  kind: Question
  error?: string
  model: string | null
  reviewUrl?: string
}
const button = { className: 'ui-btn', 'data-size': 'sm', 'data-variant': 'ghost' } as const
function ModelCheck({ model, reviewUrl, draft, moment, kind, update, error }: Props) {
  const request = useRef<AbortController | null>(null)
  const [result, setResult] = useState<Review>()
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState('')
  useEffect(() => () => request.current?.abort(), [])
  if (!reviewUrl) return null
  async function review() {
    if (!reviewUrl || pending || error) return
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setFailure('')
    try {
      const { question, choices, correct } = draft
      const response = await fetch(reviewUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ question, choices, correct, kind, index: moment.index, language: moment.quiz.language }),
      })
      const responseBody = await response.json()
      if (!response.ok) {
        setFailure(responseBody?.error || 'Check your model settings and try again.')
        return
      }
      setResult(responseBody)
    } catch {
      if (!controller.signal.aborted) setFailure('Review unavailable. Check the replay or retry.')
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }
  return <div>
    {result ? <div role="status">
      <strong>{result.verdict === 'consistent' ? 'Consistent with the log' : 'Review recommended'}</strong>
      <p>{result.reason}</p>
      {result.suggestion && result.suggestion !== draft.question && <>
        <p>{result.suggestion}</p>
        <button {...button} onClick={() => update({ ...draft, question: result.suggestion })}>Use suggestion</button>
      </>}
    </div> : <>
      <p>Send this question, answers, player surnames and the rally log to OpenAI for review with {model}. Video stays here.</p>
      <button {...button} disabled={pending || !!error} onClick={review}>{pending ? 'Checking…' : 'Check with AI'}</button>
      {failure && <p role="status">{failure}</p>}
    </>}
  </div>
}

export function QuizReview(props: Props) {
  const { moment, draft, update, error, reset } = props
  const base = moment.quiz
  const manual = draft.correct !== base.correct || draft.choices.some((v, i) => v !== base.choices[i])
  return <details className={s.review}>
    <summary>Edit question &amp; answers</summary>
    <label className={s.questionText}>On-screen question
      <input type="text" value={draft.question} maxLength={46}
        onChange={e => update({ ...draft, question: e.target.value })} />
    </label>
    <small>{base.pressure ? 'Winner verified against the score' : 'Choose the answer to reveal'}</small>
    {draft.choices.map((value, i) => <div key={i} className={s.answer}>
      <label>
        <input type="radio" disabled={!!base.pressure} name="correct" checked={draft.correct === i}
          onChange={() => update({ ...draft, correct: i })} aria-label={'Reveal ' + 'ABC'[i]} />
        {'ABC'[i]}
      </label>
      <input type="text" readOnly={!!base.pressure} aria-label={'Choice ' + 'ABC'[i]} maxLength={draft.choices.length === 2 ? 22 : 17}
        value={value} onChange={e => update({ ...draft, choices: draft.choices.map((v, j) => i === j ? e.target.value : v) })} />
    </div>)}
    <div className={s.line}>
      <small>{manual ? 'Manual answer · check the replay' : 'From the match log'}</small>
      <button {...button} onClick={reset}>Reset quiz</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <ModelCheck key={JSON.stringify([moment.index, base.language, props.kind, props.model, draft.question, draft.choices, draft.correct])}
      {...props} />
  </details>
}
