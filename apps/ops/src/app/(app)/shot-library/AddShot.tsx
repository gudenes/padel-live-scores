'use client'
import { useState } from 'react'
import { fixedSide, libraryContact } from '@/lib/vision-taxonomy'
import { type Entry, type Clip, shots } from '@/lib/shot-library'
import { api, request, Button, Select, Modal } from './controls'

export function AddShot({
  close,
  uploaded,
  imported,
}: {
  close: () => void
  uploaded: (entry: Entry) => void
  imported: (n: number) => void
}) {
  const [bulk, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [file, select] = useState<File>(),
    [id, name] = useState(''),
    [shot, setShot] = useState<Clip['shot']>('Bandeja'),
    [hand, setHand] = useState<Clip['hand']>('right'),
    [side, setSide] = useState<Clip['side']>('forehand'),
    [view, setView] = useState('Front oblique')
  async function send() {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      if (bulk) {
        if (file.size > 1500000) throw Error('Use a batch smaller than 1.5 MB.')
        const { inserted } = await request<{ inserted: number }>(api, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: file,
        })
        imported(inserted)
      } else {
        if (file.size > 20 * 1024 * 1024)
          throw Error('Maximum clip size is 20 MB.')
        const params = new URLSearchParams({ id, shot, hand, side, view })
        uploaded(
          await request<Entry>(api + '/media?' + params, {
            method: 'POST',
            headers: { 'Content-Type': 'video/mp4' },
            body: file,
          }),
        )
      }
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title="Add to shot library" busy={busy} close={close}>
      <fieldset className="sl-stack" disabled={busy}>
        <div className="sl-row">
          {['Upload MP4', 'Import measurements'].map((t, i) => (
            <Button
              key={t}
              active={bulk === !!i}
              onClick={() => {
                toggle(!!i)
                select(undefined)
                setError('')
              }}
            >
              {t}
            </Button>
          ))}
        </div>
        {bulk ? (
          <p>
            Import a vision.shots.1 JSON batch of up to 100 new clips with phase
            poses and measurements. Existing IDs are skipped. Attach each
            matching MP4 from Review clip.
          </p>
        ) : (
          <>
            <p>
              Use one complete shot with the player in view, ideally 1–5
              seconds. Select the hitting hand and shot so Vision can estimate
              five phases and measure the skeleton. MP4 up to 30 seconds and 20
              MB.
            </p>
            <strong>{libraryContact({ shot, side }).label}</strong>
            <div className="sl-fields">
              <label>
                Unique ID
                <input
                  className="ui-input"
                  value={id}
                  placeholder="EX026"
                  maxLength={48}
                  onChange={(e) => name(e.target.value.trim())}
                />
              </label>
              <label>
                Shot
                <Select
                  label="New shot"
                  choices={shots}
                  value={shot}
                  set={(v) => {
                    setShot(v)
                    setSide(fixedSide(v) ?? side)
                  }}
                />
              </label>
              <label>
                Side
                <Select
                  label="New side"
                  value={side}
                  choices={fixedSide(shot) ? [side] : ['forehand', 'backhand']}
                  set={setSide}
                />
              </label>
              <label>
                Hand
                <Select
                  label="New hand"
                  value={hand}
                  choices={['left', 'right']}
                  set={setHand}
                />
              </label>
              <label>
                Camera
                <input
                  className="ui-input"
                  value={view}
                  maxLength={50}
                  onChange={(e) => setView(e.target.value)}
                />
              </label>
            </div>
          </>
        )}
        <input
          key={String(bulk)}
          type="file"
          aria-label="Select file"
          accept={bulk ? '.json' : 'video/mp4'}
          onChange={(e) => select(e.target.files?.[0])}
        />
        <small>
          Private admin access only. Use footage you have permission to store.
          Uploads are excluded from model training.
        </small>
        {error && <p role="alert">{error}</p>}
        <Button
          data-variant="primary"
          onClick={send}
          disabled={
            !file ||
            busy ||
            (!bulk && (!/^[A-Za-z0-9_-]{1,48}$/.test(id) || !view.trim()))
          }
        >
          {busy ? 'Saving…' : bulk ? 'Import references' : 'Upload clip'}
        </Button>
      </fieldset>
    </Modal>
  )
}
