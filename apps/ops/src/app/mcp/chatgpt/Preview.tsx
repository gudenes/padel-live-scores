'use client'
import { useState } from 'react'
import Image from 'next/image'
import { Setup } from './Controls'

// Design preview only, without credentials, server actions or an authenticated session.
export function Preview() {
  const [step, advance] = useState(0)
  return (
    <div key={step} className="pc-preview">
      <span className="ui-pill" data-tone="lime">
        Local preview · {step + 1} / 4
      </span>
      {step === 0 && (
        <>
          <h2>Connect to ChatGPT</h2>
          <p>Use your invited email to unlock complimentary access. No card or credits needed.</p>
          <button className="ui-btn" data-variant="primary" onClick={() => advance(1)}>
            <Image alt="" width={19} height={19} src="/brand/google.svg" unoptimized />
            Preview Google sign-in
          </button>
          <small>Uses a sample account. Google and email sign-in are offline here.</small>
        </>
      )}
      {step === 1 && (
        <>
          <Setup preview />
          <button className="ui-btn" data-variant="primary" onClick={() => advance(2)}>
            Preview access request
          </button>
        </>
      )}
      {step === 2 && (
        <>
          <h2>Allow ChatGPT access?</h2>
          <p>
            Signed in as <b>sam@example.com</b>. ChatGPT can compare players, list events and count tournament
            starts. Private scouting data stays private.
          </p>
          <button className="ui-btn" data-variant="primary" onClick={() => advance(3)}>
            Preview read-only access
          </button>
        </>
      )}
      {step === 3 && (
        <>
          <h2>Try a question</h2>
          <p>
            In a new chat, select <b>@Padel Labs</b> and ask a question.
          </p>
          <blockquote>How many tournaments did Agustín Tapia play in 2026?</blockquote>
          <p>
            <strong>21 starts</strong>, all on Premier Padel, through 6 December 2026.
          </p>
          <small>Sample answer only. No account was connected.</small>
        </>
      )}
      {step !== 0 && (
        <button className="ui-btn" data-variant="ghost" onClick={() => advance(0)}>
          Restart preview
        </button>
      )}
    </div>
  )
}
