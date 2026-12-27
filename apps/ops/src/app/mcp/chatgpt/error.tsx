'use client'
export default function Failure({ reset }: { reset: () => void }) {
  return (
    <>
      <h2>Connection interrupted</h2>
      <p>We couldn’t verify your connection. Try again or restart setup from ChatGPT.</p>
      <button className="ui-btn" data-variant="primary" onClick={reset}>
        Try again
      </button>
    </>
  )
}
