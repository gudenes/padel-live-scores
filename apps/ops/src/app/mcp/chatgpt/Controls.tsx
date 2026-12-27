'use client'
import { useEffect, useRef, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useFormStatus } from 'react-dom'
import { resource, setupPath } from '@/lib/mcp/channel'

export function Court() {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => {
      if (media.matches) ref.current?.pause()
      else void ref.current?.play().catch(() => {})
    }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  return (
    <>
      <video
        ref={ref}
        playsInline
        muted
        loop
        preload="none"
        poster="/brand/rally-poster.jpg"
        src="/brand/rally-web.mp4"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button
        className="ui-btn pc-motion"
        data-size="sm"
        onClick={() => (playing ? ref.current?.pause() : void ref.current?.play().catch(() => {}))}
      >
        {playing ? 'Pause' : 'Play'} video
      </button>
    </>
  )
}

export function Submit({ children, variant = 'primary' }: { children: React.ReactNode; variant?: string }) {
  const { pending } = useFormStatus()
  return (
    <button className="ui-btn" data-variant={variant} disabled={pending}>
      {pending ? 'Please wait…' : children}
    </button>
  )
}

const sample = 'How many tournaments did Agustín Tapia play in 2026?'
function Copy({ value, title }: { value: string; title: string }) {
  const [status, setStatus] = useState('')
  const field = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={field}
        aria-label={title}
        className="ui-input"
        value={value}
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        className="ui-btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setStatus('Copied')
          } catch {
            field.current?.select()
            setStatus('Copy the selected text manually')
          }
        }}
      >
        {status === 'Copied' ? 'Copied ✓' : title}
      </button>
      {status && <small role="status">{status === 'Copied' ? 'Ready to paste in ChatGPT.' : status}</small>}
    </>
  )
}

export function Setup({
  linked = false,
  preview = false,
  listing = null,
}: {
  linked?: boolean
  preview?: boolean
  listing?: string | null
}) {
  if (listing && !linked)
    return (
      <>
        <h2>Open Padel Labs</h2>
        <p>
          Select the plugin in ChatGPT. You can compare players right away. For tournament histories and
          participation counts, approve access when ChatGPT asks.
        </p>
        <a className="ui-btn" data-variant="primary" href={listing} rel="noreferrer">
          Open Padel Labs in ChatGPT ↗
        </a>
      </>
    )
  return linked ? (
    <>
      <h2>ChatGPT connected</h2>
      <p>
        Start a new chat, select <strong>@Padel Labs</strong> and try a question.
      </p>
      <Copy value={sample} title="Copy question" />
      <a
        className="ui-btn"
        data-variant="primary"
        href="https://chatgpt.com/"
        target="_blank"
        rel="noreferrer"
      >
        Open ChatGPT ↗
      </a>
    </>
  ) : (
    <>
      <h2>Add Padel Labs</h2>
      <ol>
        <li>Copy the server URL below.</li>
        <li>
          In ChatGPT Plugins, select <b>+ → Add custom MCP server</b>. Name it <b>Padel Labs</b> and paste the
          URL.
        </li>
        <li>
          Choose <b>OAuth</b> with automatic registration. Create and install the plugin, then approve access.
        </li>
      </ol>
      <Copy value={resource} title="Copy server URL" />
      {preview ? (
        <small>Local preview only. This address will work after deployment.</small>
      ) : (
        <>
          <a
            className="ui-btn"
            data-variant="primary"
            href="https://chatgpt.com/plugins"
            target="_blank"
            rel="noreferrer"
          >
            Open ChatGPT Plugins ↗
          </a>
          <a className="ui-btn" data-variant="ghost" href={setupPath}>
            Check connection
          </a>
        </>
      )}
      <details>
        <summary>Can’t find the option?</summary>
        <p>
          Custom plugins depend on your account and workspace permissions. Ask your workspace admin about
          access or see{' '}
          <a
            href="https://developers.openai.com/plugins/deploy/connect-chatgpt"
            target="_blank"
            rel="noreferrer"
          >
            OpenAI’s setup guide
          </a>
          .
        </p>
      </details>
    </>
  )
}

export function PasswordLogin({ target }: { target: string }) {
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <details>
      <summary>Sign in with a password</summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          if (busy) return
          setBusy(true)
          setFailed(false)
          const data = new FormData(event.currentTarget)
          try {
            const result = await signIn('credentials', {
              redirect: false,
              redirectTo: target,
              email: String(data.get('email')),
              password: String(data.get('password')),
            })
            if (result?.ok && !result.error && result.url) {
              window.location.assign(target)
              return
            }
          } catch {
            // Keep the original OAuth request available for a retry.
          }
          setFailed(true)
          setBusy(false)
        }}
      >
        <label>
          Email address
          <input
            className="ui-input"
            type="email"
            name="email"
            autoComplete="username"
            required
            maxLength={254}
          />
        </label>
        <label>
          Password
          <input
            className="ui-input"
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button className="ui-btn" data-variant="primary" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        {failed && <small role="alert">Couldn’t sign in. Check your details or try again later.</small>}
      </form>
    </details>
  )
}
