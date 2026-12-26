'use client'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui'
import layout from './report.module.css'

type Preview = {
  digest: string
  matchId: string
  names: string[]
  sets: { a: number; b: number }[]
  points: number
  contacts: number
  attempts: number
  file: string
  version?: '1.4'
  linkedMeasurements?: boolean
  preserved?: boolean
  research?: boolean
  held?: number[]
  saved: boolean
}
export default function UltraImport({ matchId }: { matchId: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function reset() {
    setPreview(null)
    setError('')
  }
  async function submit() {
    const source = file.current?.files?.[0]
    if (!source || busy) return
    if (source.size > 6000000) {
      setError('The report exceeds the 6 MB limit.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const action = preview ? 'publish' : 'preview'
      const response = await fetch('/api/internal/lab-vision/ultra/' + matchId + '?action=' + action, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(preview ? { 'X-Ultra-Digest': preview.digest } : {}),
        },
        body: source,
      })
      const data = await response.json()
      if (!response.ok) {
        setPreview(null)
        setError(data.error || 'Unable to verify this report.')
        return
      }
      if (data.matchId !== matchId || data.saved !== !!preview || (preview && data.digest !== preview.digest))
        throw Error()
      if (data.saved) {
        if (preview?.version === '1.4' && !data.preserved) throw Error()
        if (data.research) window.location.assign('/scouting/' + matchId + '/report?tab=research')
        else window.location.reload()
        return
      }
      setPreview(data)
    } catch {
      setPreview(null)
      setError(
        preview
          ? 'Save unconfirmed. Refresh the server copy before trying again.'
          : 'Preview unavailable. Check your connection and file.'
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="sm" aria-haspopup="dialog" type="button" onClick={() => dialog.current?.showModal()}>
        Publish LabVision Ultra
      </Button>
      <dialog
        ref={dialog}
        className={layout.ultraDialog}
        aria-labelledby="ultra-title"
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
        onClose={() => {
          reset()
          if (file.current) file.current.value = ''
        }}
      >
        <div className={layout.shareDialogHeading}>
          <h2 id="ultra-title">Publish LabVision Ultra</h2>
        </div>
        <p>
          Choose a frozen 1.2, 1.3 or 1.4 first report with verified tracking. Research packages stay separate
          from official statistics.
        </p>
        <input
          ref={file}
          type="file"
          className="ui-input"
          aria-label="Ultra report package"
          accept=".json,application/json"
          disabled={busy}
          onChange={() => {
            reset()
            if (file.current?.files?.length) void submit()
          }}
        />
        {preview && (
          <>
            <p>
              <strong>
                {preview.names.slice(0, 2).join(' / ')} vs {preview.names.slice(2).join(' / ')}
              </strong>
              <br />
              {preview.sets.map((s) => s.a + '–' + s.b).join(' · ')}
            </p>
            <dl>
              <dt>Points</dt>
              <dd>{preview.points}</dd>
              <dt>Contacts</dt>
              <dd>{preview.contacts}</dd>
              {preview.research ? (
                <>
                  <dt>Points held for review</dt>
                  <dd>{preview.held?.length}</dd>
                </>
              ) : (
                <>
                  <dt>Smash attempts</dt>
                  <dd>{preview.attempts}</dd>
                  <dt>Linked video</dt>
                  <dd>{preview.file}</dd>
                </>
              )}
              <dt>SHA-256</dt>
              <dd>
                <code>{preview.digest}</code>
              </dd>
            </dl>
            <p>
              {preview.research
                ? 'Publishes a separate Ultra report to authorized viewers. Held points are excluded from player totals.'
                : preview.version === '1.4'
                  ? 'Publishing saves the first scout, updates player totals and preserves the full 1.4 measurements.' +
                    (preview.linkedMeasurements
                      ? ' Existing tracking will be linked without running another analysis.'
                      : '')
                  : 'Publishing saves the first scout and makes it visible to people with report access.'}
            </p>
          </>
        )}
        {busy && <p role="status">{preview ? 'Saving and verifying…' : 'Checking the frozen report…'}</p>}
        {error && <p role="alert">{error}</p>}
        <div className={layout.headerActions}>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
          <Button type="button" variant="primary" disabled={!preview || busy} onClick={() => void submit()}>
            {preview?.research ? 'Publish research report' : 'Publish first report'}
          </Button>
        </div>
      </dialog>
    </>
  )
}
