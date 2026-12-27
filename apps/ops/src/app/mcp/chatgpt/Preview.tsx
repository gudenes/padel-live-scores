'use client'
import { useState } from 'react'
import Image from 'next/image'
import { Setup } from './Controls'

// This development-only panel illustrates the proposed directory experience.
// It never obtains credentials, creates a grant or authorizes a request.
const events = ['Mexico Major', 'Kuwait Major', 'Milano P1']
export function Preview() {
  const [step, advance] = useState<'answer' | 'compare' | 'authorize' | 'events' | 'setup'>('answer')
  const [linked, link] = useState(false)
  const history = () => advance(linked ? 'events' : 'authorize')
  if (step === 'setup')
    return (
      <>
        <Setup preview />
        <button className="ui-btn" data-variant="ghost" onClick={() => advance('answer')}>
          Back to conversation
        </button>
      </>
    )
  return (
    <div key={step} className="pc-preview" aria-live="polite">
      <span className="ui-pill" data-tone="lime">
        ChatGPT preview · {linked ? 'Sample account' : 'No sign-in'}
      </span>
      <blockquote>
        {step === 'compare'
          ? 'How does that compare with Gemma Triay?'
          : step === 'answer'
            ? 'How many tournaments did Agustín Tapia play in 2026?'
            : 'Which three did Tapia play most recently?'}
      </blockquote>
      {step === 'authorize' ? (
        <>
          <h2>Link Padel Labs?</h2>
          <p>
            Tournament history requires an invited account. Your totals and comparisons are still available
            here.
          </p>
          <button
            className="ui-btn"
            data-variant="primary"
            onClick={() => {
              link(true)
              advance('events')
            }}
          >
            <Image alt="" width={18} height={18} src="/brand/google.svg" unoptimized />
            Simulate Google approval
          </button>
          <button className="ui-btn" data-variant="ghost" onClick={() => advance('answer')}>
            Keep browsing without linking
          </button>
          <small>Demo only. A real authorization may open a sign-in window.</small>
        </>
      ) : (
        <>
          {step === 'answer' ? (
            <>
              <h2>21 tournament starts</h2>
              <p>Agustín Tapia started 21 Premier Padel events and no FIP Tour events.</p>
            </>
          ) : step === 'compare' ? (
            <>
              <h2>Triay played two more</h2>
              <div className="pc-comparison">
                {[
                  ['Gemma Triay', 23],
                  ['Agustín Tapia', 21],
                ].map(([name, n]) => (
                  <div key={name}>
                    <div>
                      <strong>{name}</strong>
                      <b>{n}</b>
                    </div>
                    <progress aria-label={String(name)} value={n} max={23} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2>Tapia’s last three</h2>
              <ol>
                {events.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ol>
            </>
          )}
          <small>Padel Labs · 2026 season through 6 December</small>
          {step !== 'compare' && (
            <button className="ui-btn" data-variant="primary" onClick={() => advance('compare')}>
              Compare with Gemma Triay
            </button>
          )}
          {step !== 'events' && (
            <button className="ui-btn" onClick={history}>
              Show Tapia’s last three events
            </button>
          )}
          {step !== 'answer' && (
            <button className="ui-btn" data-variant="ghost" onClick={() => advance('answer')}>
              Back to Tapia’s total
            </button>
          )}
          <details>
            <summary>About this preview</summary>
            <p>
              Sample conversation using reviewed figures. The public listing is pending. No account is
              connected.
            </p>
            <button className="ui-btn" onClick={() => advance('setup')}>
              Private pilot setup
            </button>
            {linked && (
              <button
                className="ui-btn"
                data-variant="ghost"
                onClick={() => {
                  link(false)
                  advance('answer')
                }}
              >
                Reset sample account
              </button>
            )}
          </details>
        </>
      )}
    </div>
  )
}
