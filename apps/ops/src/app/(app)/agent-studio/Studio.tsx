'use client'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/IconSprite'
import {
  profiles,
  type Profile,
  type Turn,
  type Settings,
  type StudioRequest,
  type Snapshot,
  type Result,
} from '@/lib/agent-studio/types'
import css from './studio.module.css'

const tabs = ['Models', 'Context', 'Knowledge', 'Memory', 'Guardrails', 'Trace', 'Versions'] as const
type Tab = (typeof tabs)[number]
const examples = [
  'What does a provisional score mean?',
  'What should I practice next?',
  'Compare the two recordings.',
]
const labels = { admin: 'Admin', hub: 'Hub', vision: 'Vision' }

async function api<T>(request: StudioRequest): Promise<T> {
  const res = await fetch('/api/internal/agent-studio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({ error: 'Invalid server response.' }))
  if (!res.ok || data.error) throw new Error(data.error || 'Request failed.')
  return data
}
function Switch({ label, value, update }: { label: string; value: boolean; update: (v: boolean) => void }) {
  return (
    <button
      type="button"
      className="ui-switch"
      role="switch"
      aria-checked={value}
      data-on={value}
      onClick={() => update(!value)}
    >
      <span className="ui-switch-track" />
      {label}
    </button>
  )
}
function Area({
  label,
  value,
  onChange,
  limit = 4000,
  rows = 4,
  hint,
}: {
  label: string
  value: string
  onChange: (s: string) => void
  limit?: number
  rows?: number
  hint?: string
}) {
  return (
    <label className={css.field}>
      <b>{label}</b>
      <textarea
        className="ui-input"
        value={value}
        rows={rows}
        maxLength={limit}
        placeholder={hint}
        onChange={(e) => onChange(e.target.value)}
      />
      <small>
        {value.length.toLocaleString()} / {limit.toLocaleString()}
      </small>
    </label>
  )
}
export default function Studio() {
  const [profile, setProfile] = useState<Profile>('vision')
  const [snap, setSnap] = useState<Snapshot>()
  const [draft, setDraft] = useState<Settings>()
  const [pref, setPref] = useState('')
  const [context, setContext] = useState('')
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [result, setResult] = useState<Result>()
  const [tab, setTab] = useState<Tab>('Models')
  const [busy, setBusy] = useState('Loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [playing, setPlaying] = useState(-1)
  const chat = useRef<HTMLDivElement>(null)
  const firstRef = useRef<HTMLDetailsElement>(null)
  const inspector = useRef<HTMLElement>(null)
  const dirty = JSON.stringify(snap?.settings) !== JSON.stringify(draft)
  const pending = dirty || pref !== (snap?.memory ?? '')
  function select(t: Tab) {
    setTab(t)
    if (matchMedia('(max-width:980px)').matches) inspector.current?.scrollIntoView({ behavior: 'smooth' })
  }
  useEffect(() => {
    let active = true
    api<Snapshot>({ action: 'load', profile })
      .then((v) => {
        if (active) {
          setSnap(v)
          setDraft(v.settings)
          setPref(v.memory)
          setBusy('')
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message)
          setBusy('')
        }
      })
    return () => {
      active = false
    }
  }, [profile])
  useEffect(() => {
    if (!pending) return
    const stop = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', stop)
    return () => window.removeEventListener('beforeunload', stop)
  }, [pending])
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight
  }, [turns, busy])
  useEffect(() => {
    if (playing < 0 || !result) return
    const timer = setTimeout(() => setPlaying(playing + 1 < result.trace.length ? playing + 1 : -1), 1100)
    return () => clearTimeout(timer)
  }, [playing, result])
  async function perform(task: string, fn: () => Promise<void>) {
    setError('')
    setNotice('')
    setPlaying(-1)
    setBusy(task)
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.')
    } finally {
      setBusy('')
    }
  }
  if (!draft || !snap)
    return (
      <div className="ui-page">
        <h1 className="ui-ph-title">Agent Studio</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="ui-btn" onClick={() => location.reload()}>
              Retry
            </button>
          </>
        ) : (
          <p>Loading configuration…</p>
        )}
      </div>
    )
  const config = draft,
    loaded = snap,
    docs = config.documents
  const patch = (part: Partial<Settings>) => {
    setDraft({ ...config, ...part })
    setNotice('')
  }
  const editDoc = (index: number, delta: Partial<Settings['documents'][number]>) =>
    patch({ documents: docs.map((d, i) => (i === index ? { ...d, ...delta } : d)) })
  function switchProfile(p: Profile) {
    if (p === profile || busy) return
    if (
      (pending || turns.length || context || question) &&
      !confirm('Switch profiles? This clears the current chat, test context and unsaved edits.')
    )
      return
    setSnap(undefined)
    setDraft(undefined)
    setBusy('Loading')
    setError('')
    setNotice('')
    setContext('')
    setQuestion('')
    setTurns([])
    setResult(undefined)
    setPlaying(-1)
    setTab('Models')
    setProfile(p)
  }
  function run(retry = false) {
    const text = retry ? turns.at(-1)?.question : question.trim()
    const history = retry ? turns.slice(0, -1) : turns
    if (!text || busy || !loaded.ready) return
    void perform('Running', async () => {
      const out = await api<Result>({
        action: 'run',
        profile,
        question: text,
        context,
        history: history.slice(-8),
        settings: config,
      })
      setResult(out)
      setTurns([...history, { question: text, answer: out.answer }].slice(-30))
      if (!retry) setQuestion('')
      setPlaying(0)
      setTab('Trace')
    })
  }
  function save() {
    void perform('Saving', async () => {
      const { revision } = await api<{ revision: number }>({
        action: 'save',
        profile,
        settings: config,
        revision: loaded.revision,
      })
      setSnap({
        ...loaded,
        revision,
        settings: config,
        versions: [{ revision, created_at: new Date().toISOString() }, ...loaded.versions].slice(0, 30),
      })
      setNotice('Saved version ' + revision + ' for ' + labels[profile] + '.')
    })
  }
  const tools =
    Number(config.search && docs.some((d) => d.enabled && !d.pinned)) +
    Number(config.evidence === 'auto' && !!context.trim())
  const flow: [Tab, string, string, string, string][] = [
    ['Context', 'Message & access', 'users', labels[profile] + ' · Operator only', 'Message'],
    [
      'Memory',
      'Memory',
      'today',
      config.history + ' turns · ' + (config.recall ? 'Recall on' : 'Recall off'),
      'Memory',
    ],
    [
      'Context',
      'Context builder',
      'grid',
      docs.filter((d) => d.enabled && d.pinned).length +
        ' pinned · ' +
        (context.trim() && config.evidence !== 'off'
          ? config.evidence === 'always'
            ? 'Session included'
            : 'Session available'
          : 'No session text'),
      'Context',
    ],
    [
      'Models',
      'AI · Tool decision',
      'matrix',
      tools ? config.decision : 'Skipped without tools',
      'Tool decision',
    ],
    ['Knowledge', 'Read-only tools', 'server', tools + ' available', 'Tools'],
    ['Models', 'AI · Coach reply', 'matrix', config.reply, 'Coach model'],
    [
      'Guardrails',
      'Guardrails',
      'check',
      config.citations ? 'Source required' : 'Source IDs checked',
      'Guardrails',
    ],
  ]
  const active = result?.trace[playing]?.step
  return (
    <div className={css.studio}>
      <header className={css.top}>
        <div>
          <h1>Agent Studio</h1>
          <p>Test shared AI settings privately in Admin.</p>
        </div>
        <div className={css.row}>
          <label>
            Profile{' '}
            <select
              aria-label="Profile"
              className="ui-select"
              value={profile}
              disabled={!!busy}
              onChange={(e) => switchProfile(e.target.value as Profile)}
            >
              {profiles.map((p) => (
                <option key={p} value={p}>
                  {labels[p]}
                </option>
              ))}
            </select>
          </label>
          <button className="ui-btn" onClick={() => select('Versions')}>
            {dirty ? 'Unsaved draft' : snap.revision ? 'Version ' + snap.revision : 'Starter draft'}
          </button>
          <button
            className="ui-btn"
            data-variant="primary"
            disabled={!!busy || (!dirty && snap.revision > 0)}
            onClick={save}
          >
            {busy === 'Saving' ? 'Saving…' : 'Save version'}
          </button>
        </div>
      </header>
      {error && (
        <div className={css.error} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <p role="status" className={css.notice}>
          {notice}
        </p>
      )}
      {!snap.ready && (
        <p className={css.error}>
          Model API unavailable. Configure OPENAI_API_KEY on the admin server to run a test.
        </p>
      )}
      <div className={css.columns}>
        <section className={'ui-panel ' + css.panel}>
          <div className="ui-panel-head">
            <h2>Playground</h2>
            <button
              className="ui-btn"
              data-size="sm"
              disabled={!!busy}
              onClick={() => {
                setTurns([])
                setQuestion('')
                setContext('')
                setPlaying(-1)
                setResult(undefined)
                setError('')
              }}
            >
              New session
            </button>
          </div>
          <div className={css.chat} ref={chat} aria-live="polite">
            {!turns.length && busy !== 'Running' && (
              <div className={css.empty}>
                <div className={css.court}>
                  <svg viewBox="0 0 280 90" role="img" aria-label="Padel court">
                    <path d="M25 14h230v62H25zM60 14v62m160 0V14M60 45h160" stroke="#90cdbc" fill="none" />
                    <path d="M140 10v70" stroke="white" strokeWidth="2" />
                    <path d="M42 64Q146 3 204 29" stroke="#d6ff82" strokeDasharray="4 4" fill="none" />
                    <circle cx="204" cy="29" r="6" fill="#c7ef63" />
                  </svg>
                </div>
                <h3>Try the {labels[profile]} profile</h3>
                <p>
                  Use a sample question or add session evidence under Context. Tests call the model API with
                  the current draft.
                </p>
                {examples.map((x) => (
                  <button key={x} className="ui-btn" data-size="sm" onClick={() => setQuestion(x)}>
                    {x}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={css.turn}>
                <div className={css.bubble}>{t.question}</div>
                <b>{labels[profile]} AI</b>
                <div>{t.answer}</div>
              </div>
            ))}
            {busy === 'Running' && <p className={css.running}>Running the draft…</p>}
            {result?.sources.map((s) => (
              <details key={s.id} className={css.source}>
                <summary>
                  {s.id} · {s.title}
                </summary>
                {s.text}
              </details>
            ))}
          </div>
          <form
            className={css.compose}
            onSubmit={(e) => {
              e.preventDefault()
              run()
            }}
          >
            <textarea
              aria-label="Test message"
              disabled={!!busy}
              className="ui-input"
              rows={3}
              value={question}
              maxLength={2000}
              placeholder="Ask a question…"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  run()
                }
              }}
            />
            <div className={css.row}>
              <button
                type="button"
                data-size="sm"
                className="ui-btn"
                disabled={!turns.length || !!busy || !snap.ready}
                onClick={() => run(true)}
              >
                Rerun last
              </button>
              <button
                className="ui-btn"
                data-variant="primary"
                disabled={!question.trim() || !!busy || !snap.ready}
              >
                Send
              </button>
            </div>
            <small>API usage is billable. Use approved test data only.</small>
          </form>
        </section>
        <section className={'ui-panel ' + css.panel + ' ' + css.flow}>
          <div className="ui-panel-head">
            <h2>Agent flow</h2>
            <button
              className="ui-btn"
              data-size="sm"
              disabled={!result || !!busy}
              onClick={() => {
                setTab('Trace')
                setPlaying(playing < 0 ? 0 : -1)
              }}
            >
              {playing < 0 ? 'Replay trace' : 'Stop replay'}
            </button>
          </div>
          <div className={css.map}>
            {flow.map(([t, label, icon, value, event]) => {
              const ran = result?.trace.find((e) => e.step === event)
              return (
                <article
                  key={label}
                  data-ai={t === 'Models'}
                  data-active={active === event || (!active && tab === t)}
                  onClick={() => select(t)}
                >
                  <span className={css.symbol}>
                    <Icon id={icon} />
                  </span>
                  <div>
                    <h3>{label}</h3>
                    <p>
                      {playing >= 0
                        ? ran?.model || ran?.summary || (event ? 'Skipped' : labels[profile])
                        : value}
                    </p>
                  </div>
                  <button
                    className="ui-btn"
                    data-variant="ghost"
                    data-size="sm"
                    aria-label={'Configure ' + label}
                    onClick={(e) => {
                      e.stopPropagation()
                      select(t)
                    }}
                  >
                    ›
                  </button>
                </article>
              )
            })}
          </div>
          <div className={css.caption}>
            {busy === 'Running'
              ? 'Waiting for API response…'
              : playing >= 0
                ? 'Trace replay · ' + active
                : result
                  ? 'Last run · ' + result.elapsed + ' ms · ' + (result.blocked ? 'Blocked' : 'Released')
                  : 'Select a step to configure it'}
          </div>
        </section>
        <section className={'ui-panel ' + css.panel} ref={inspector}>
          <nav className={css.tabs}>
            {tabs.map((t) => (
              <button
                key={t}
                className="ui-chip"
                data-on={tab === t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          <fieldset className={css.editor} key={tab} disabled={!!busy}>
            {tab === 'Models' && (
              <>
                <h2>AI models</h2>
                <p>OpenAI API · Server credentials</p>
                {(['decision', 'reply'] as const).map((k) => (
                  <label key={k} className={css.field}>
                    <b>{k === 'decision' ? 'Tool decision' : 'Coach reply'}</b>
                    <select
                      className="ui-select"
                      value={config[k]}
                      onChange={(e) => patch({ [k]: e.target.value })}
                    >
                      {!snap.models.includes(config[k]) && (
                        <option disabled value={config[k]}>
                          {config[k]} (unavailable)
                        </option>
                      )}
                      {snap.models.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                    <small>
                      {k === 'decision'
                        ? 'Selects read-only tools when available.'
                        : 'Writes a reply using the selected evidence.'}
                    </small>
                  </label>
                ))}
                <div className={css.box}>
                  <b>Where data goes</b>
                  <p>
                    The decision model gets the question, selected memory and source titles. The reply model
                    also gets pinned content and retrieved passages.
                  </p>
                </div>
                <p>
                  Changes apply to your next test. Saved versions stay in Admin until another application is
                  connected.
                </p>
              </>
            )}
            {tab === 'Context' && (
              <>
                <h2>Context builder</h2>
                <Area
                  label="Agent instructions"
                  value={config.instructions}
                  limit={6000}
                  rows={6}
                  onChange={(instructions) => patch({ instructions })}
                />
                <Area
                  label="When to use tools"
                  value={config.toolGuidance}
                  limit={2000}
                  onChange={(toolGuidance) => patch({ toolGuidance })}
                />
                <label className={css.field}>
                  <b>Session context</b>
                  <select
                    className="ui-select"
                    value={config.evidence}
                    onChange={(e) => patch({ evidence: e.target.value as Settings['evidence'] })}
                  >
                    <option value="always">Always include when provided</option>
                    <option value="auto">Let the model decide</option>
                    <option value="off">Off</option>
                  </select>
                </label>
                <Area
                  label="Current session only"
                  hint="Paste an approved sample report, score or observation…"
                  limit={10000}
                  rows={7}
                  value={context}
                  onChange={setContext}
                />
                <p>
                  Only the reply model receives session text. New session clears it. Add permanent context in
                  Knowledge.
                </p>
              </>
            )}
            {tab === 'Knowledge' && (
              <>
                <h2>Knowledge base</h2>
                <p>
                  Pin references for every answer (8,000 characters total). Searchable documents use keyword
                  matching (180,000 characters total).
                </p>
                <Switch
                  label="Allow knowledge search"
                  value={config.search}
                  update={(search) => patch({ search })}
                />
                <label className={css.field}>
                  Search passages per test
                  <select
                    className="ui-select"
                    value={config.maxSources}
                    onChange={(e) => patch({ maxSources: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="ui-btn"
                  disabled={docs.length >= 30}
                  onClick={() => {
                    patch({
                      documents: [
                        { title: 'New reference', content: '', enabled: true, pinned: false },
                        ...docs,
                      ],
                    })
                    requestAnimationFrame(() => {
                      if (firstRef.current) {
                        firstRef.current.open = true
                        firstRef.current.querySelector('input')?.select()
                      }
                    })
                  }}
                >
                  + New reference
                </button>
                <label className={css.field}>
                  Import .txt or .md
                  <input
                    type="file"
                    accept=".txt,.md,text/plain,text/markdown"
                    disabled={docs.length >= 30}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file)
                        void perform('Importing', async () => {
                          if (file.size > 160000 || !/[.](md|txt)$/i.test(file.name))
                            throw Error('Choose a text or Markdown file under 160 KB.')
                          const content = await file.text()
                          if (!content.trim() || content.length > 40000 || content.includes('\0'))
                            throw Error('Use plain text with 1 to 40,000 characters.')
                          patch({
                            documents: [
                              { title: file.name.slice(0, 120), content, enabled: true, pinned: false },
                              ...docs,
                            ],
                          })
                        })
                    }}
                  />
                </label>
                <small>
                  Up to 30 references. Shared with operators of this profile when saved. Previous versions
                  retain removed content.
                </small>
                {docs.map((d, i) => (
                  <details className={css.source} key={i} ref={i === 0 ? firstRef : undefined}>
                    <summary>
                      {d.title || 'Untitled'} · {!d.enabled ? 'Off' : d.pinned ? 'Pinned' : 'Search'}
                    </summary>
                    <label className={css.field}>
                      Title
                      <input
                        className="ui-input"
                        maxLength={120}
                        value={d.title}
                        onChange={(e) => editDoc(i, { title: e.target.value })}
                      />
                    </label>
                    <Area
                      label="Content"
                      value={d.content}
                      rows={6}
                      limit={40000}
                      onChange={(content) => editDoc(i, { content })}
                    />
                    <div className={css.row}>
                      <Switch
                        label="Enabled"
                        value={d.enabled}
                        update={(enabled) => editDoc(i, { enabled })}
                      />
                      <Switch label="Pinned" value={d.pinned} update={(pinned) => editDoc(i, { pinned })} />
                    </div>
                    <button
                      className="ui-btn"
                      data-variant="danger"
                      data-size="sm"
                      onClick={() => {
                        if (confirm('Remove this reference from the draft?'))
                          patch({ documents: docs.filter((_, j) => i !== j) })
                      }}
                    >
                      Remove from draft
                    </button>
                  </details>
                ))}
              </>
            )}
            {tab === 'Memory' && (
              <>
                <h2>Conversation memory</h2>
                <label className={css.field}>
                  Recent turns to include
                  <select
                    className="ui-select"
                    value={config.history}
                    onChange={(e) => patch({ history: Number(e.target.value) })}
                  >
                    {Array.from({ length: 9 }, (_, i) => (
                      <option key={i} value={i}>
                        {i || 'Off'}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  Previous answers can carry over facts from earlier settings. Start a new session to clear
                  this tab’s chat and session text.
                </p>
                <Switch
                  label="Recall my saved preferences"
                  value={config.recall}
                  update={(recall) => patch({ recall })}
                />
                <Area
                  label="My long-term preferences"
                  hint="Example — Give me one cue at a time."
                  limit={2000}
                  rows={6}
                  value={pref}
                  onChange={setPref}
                />
                <button
                  className="ui-btn"
                  disabled={pref === snap.memory}
                  onClick={() =>
                    void perform('Updating', async () => {
                      const v = await api<{ memory: string }>({ action: 'memory', profile, content: pref })
                      setSnap({ ...loaded, memory: v.memory })
                      setPref(v.memory)
                      setNotice(v.memory ? 'Preferences saved.' : 'Preferences cleared.')
                    })
                  }
                >
                  {pref.trim() ? 'Save my preferences' : 'Clear my preferences'}
                </button>
                <p>
                  Only saved preferences are used in tests. They are private to your account and this profile,
                  separate from shared versions. Leave blank and save to delete them.
                </p>
              </>
            )}
            {tab === 'Guardrails' && (
              <>
                <h2>Guardrails</h2>
                <Area
                  label="Guidance for the reply model"
                  value={config.guidance}
                  rows={6}
                  onChange={(guidance) => patch({ guidance })}
                />
                <Switch
                  label="Require a cited source"
                  value={config.citations}
                  update={(citations) => patch({ citations })}
                />
                <Area
                  label="Blocked phrases · one per line"
                  limit={1200}
                  value={config.blocked}
                  onChange={(blocked) => patch({ blocked })}
                />
                <p>
                  Matching text blocks messages and replies. Matching documents, session text and memory are
                  omitted. Matching ignores case, accents and extra whitespace.
                </p>
                <div className={css.box}>
                  <b>Always checked</b>
                  <p>
                    Only read-only tools are available. The service rejects HTTP links and unknown source IDs.
                    Check the passages to verify that they support the answer.
                  </p>
                </div>
              </>
            )}
            {tab === 'Trace' && (
              <>
                <h2>Last test</h2>
                {!result ? (
                  <p>Send a message to inspect the model requests, retrieved passages and release checks.</p>
                ) : (
                  <>
                    <div className={css.box}>
                      <b>
                        {result.blocked ? 'Blocked' : 'Released'} · {result.elapsed.toLocaleString()} ms
                      </b>
                      <p>
                        {result.inputTokens.toLocaleString()} input tokens ·{' '}
                        {result.outputTokens.toLocaleString()} output tokens
                      </p>
                    </div>
                    <p>
                      Recorded actions and inputs for the last test. Rerun after changing the draft to see the
                      effect.
                    </p>
                    {result.trace.map((event, i) => (
                      <details className={css.source} key={i} data-active={playing === i}>
                        <summary>
                          <b>{event.step}</b>
                          {event.ms !== undefined && ' · ' + event.ms + ' ms'}
                          <p>{event.summary}</p>
                        </summary>
                        {event.model && <p>{event.model}</p>}
                        <pre>{JSON.stringify(event.detail, null, 2)}</pre>
                      </details>
                    ))}
                  </>
                )}
              </>
            )}
            {tab === 'Versions' && (
              <>
                <h2>{labels[profile]} versions</h2>
                <p>
                  Open a previous configuration as a draft. Save it as a new version to restore it. The latest
                  30 versions are shown here.
                </p>
                <button
                  className="ui-btn"
                  onClick={() => {
                    if (pending && !confirm('Discard unsaved settings and preference edits?')) return
                    void perform('Loading', async () => {
                      const v = await api<Snapshot>({ action: 'load', profile })
                      setSnap(v)
                      setDraft(v.settings)
                      setPref(v.memory)
                      setNotice('Latest configuration loaded.')
                    })
                  }}
                >
                  Reload latest
                </button>
                {loaded.versions.length === 0 && <p>No saved versions yet.</p>}
                {loaded.versions.map((v) => (
                  <div className={css.version} key={v.revision}>
                    <div>
                      <b>
                        Version {v.revision}
                        {v.revision === loaded.revision ? ' · Current' : ''}
                      </b>
                      <p>{new Date(v.created_at).toLocaleString()}</p>
                    </div>
                    <button
                      className="ui-btn"
                      data-size="sm"
                      onClick={() => {
                        if (dirty && !confirm('Replace the current draft?')) return
                        void perform('Loading', async () => {
                          const data = await api<Snapshot>({ action: 'load', profile, revision: v.revision })
                          setDraft(data.settings)
                          setNotice('Loaded version ' + v.revision + ' into the draft.')
                        })
                      }}
                    >
                      Open
                    </button>
                  </div>
                ))}
              </>
            )}
          </fieldset>
        </section>
      </div>
    </div>
  )
}
