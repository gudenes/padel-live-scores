'use client'
import { useEffect, useState } from 'react'
import { issuer } from '@/lib/mcp/channel'

type Invitation = {
  id: string
  email: string
  expires_at: string
  last_used_at: string | null
  revoked_at: string | null
}
const path = '/api/internal/chatgpt-access'
async function list() {
  const response = await fetch(path, { cache: 'no-store' })
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data as { grants: Invitation[]; configured: boolean }
}
export default function ChatGPTInvitations() {
  const [model, update] = useState<Awaited<ReturnType<typeof list>>>()
  const [email, setEmail] = useState('')
  const [feedback, notify] = useState('')
  const [busy, saving] = useState(false)
  useEffect(() => {
    let stopped = false
    list()
      .then((result) => {
        if (!stopped) update(result)
      })
      .catch(() => {
        if (!stopped) notify('The ChatGPT pilot database is unavailable.')
      })
    return () => {
      stopped = true
    }
  }, [])
  async function change(action: 'grant' | 'revoke', address: string) {
    if (action === 'revoke' && !confirm('Disconnect ChatGPT and revoke the invitation for ' + address + '?'))
      return
    notify('')
    saving(true)
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, email: address }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      setEmail('')
      notify(
        action === 'grant'
          ? 'Access granted for 90 days. Copy the setup link and share it with ' +
              address +
              '. No email was sent.'
          : 'Access revoked.',
      )
      update(await list())
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Refresh the page to check access.')
    } finally {
      saving(false)
    }
  }
  return (
    <section className="ui-panel access-form">
      <h2>Padel Labs for ChatGPT</h2>
      <p>
        Complimentary access to reviewed tournament starts only. No charges, private scouting records, admin
        privileges or manual tokens.
      </p>
      {model && !model.configured && (
        <p role="status">Configure the ChatGPT reader before inviting someone.</p>
      )}
      <form
        className="access-fields"
        onSubmit={(e) => {
          e.preventDefault()
          void change('grant', email.trim().toLowerCase())
        }}
      >
        <label>
          Google or email account
          <input
            className="ui-input"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <button className="ui-btn" data-variant="primary" disabled={busy || !model?.configured}>
          Grant complimentary access
        </button>
      </form>
      <div className="access-fields">
        <label>
          Setup link
          <input className="ui-input" readOnly value={issuer} onFocus={(e) => e.target.select()} />
        </label>
        <button
          type="button"
          className="ui-btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(issuer)
              notify('Link copied. Only invited accounts can connect.')
            } catch {
              notify('Select the setup link and copy it manually.')
            }
          }}
        >
          Copy setup link
        </button>
      </div>
      <p className="access-message" role="status">
        {feedback}
      </p>
      {model?.grants.map((g) => {
        const active = !g.revoked_at && new Date(g.expires_at) > new Date()
        return (
          <div key={g.id} className="person-row">
            <div className="identity">
              <strong>{g.email}</strong>
              <small>
                {g.revoked_at ? 'Revoked' : !active ? 'Expired' : g.last_used_at ? 'Used' : 'Invited'} ·{' '}
                {new Date(g.expires_at).toLocaleDateString()}
              </small>
            </div>
            <button
              className="ui-btn"
              data-variant={active ? 'danger' : 'default'}
              disabled={busy || (!active && !model.configured)}
              onClick={() => void change(active ? 'revoke' : 'grant', g.email)}
            >
              {active ? 'Revoke invitation' : 'Invite again'}
            </button>
          </div>
        )
      })}
    </section>
  )
}
