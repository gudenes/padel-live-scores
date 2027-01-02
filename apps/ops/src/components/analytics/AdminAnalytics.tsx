'use client'
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { Icon } from '@/components/IconSprite'
import type { AdminAnalyticsConfig } from '@/lib/posthog/admin-config'
import {
  capture,
  choose,
  permission,
  screenName,
  subscribe,
  type Feature,
  type Usage,
} from '@/lib/posthog/admin-usage'
import css from './AdminAnalytics.module.css'

const UsageContext = createContext<Usage | null>(null)
const Preferences = createContext<(() => void) | null>(null)
export function useUsage() {
  return useContext(UsageContext)
}
export function useFeatureView(feature: Feature, action: string | null) {
  const usage = useUsage()
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (!usage || !action) {
      last.current = null
      return
    }
    const key = feature + ':' + action
    if (last.current === key) return
    last.current = key
    usage(feature, action)
  }, [usage, feature, action])
}

export function PreferencesItem({ close }: { close: () => void }) {
  const open = useContext(Preferences)
  if (!open) return null
  return (
    <button
      type="button"
      className="um-signout ui-btn"
      data-variant="ghost"
      role="menuitem"
      onClick={() => {
        close()
        open()
      }}
    >
      <Icon id="odds" />
      Analytics preferences
    </button>
  )
}

function Pages({ config }: { config: AdminAnalyticsConfig }) {
  const path = usePathname()
  const params = useSearchParams()
  const screen = screenName(path, params)
  // Compare destinations locally. Filter/sort changes are not page views.
  const entity =
    path === '/scouting/players'
      ? params.get('player')
      : path === '/scouting/projects'
        ? params.get('project')
        : null
  const destination = JSON.stringify([path, screen, entity])
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (last.current === destination) return
    last.current = destination
    if (screen) capture(config)
  }, [config, screen, destination])
  return null
}

export function AdminAnalytics({
  config,
  children,
}: {
  config: AdminAnalyticsConfig | null
  children: ReactNode
}) {
  if (!config) return children
  return (
    <Settings key={config.distinctId} config={config}>
      {children}
    </Settings>
  )
}
function Settings({ config, children }: { config: AdminAnalyticsConfig; children: ReactNode }) {
  const choice = useSyncExternalStore(
    subscribe,
    () => permission(config.distinctId),
    () => undefined,
  )
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const enabled = choice === true && !failed
  const usage = useCallback<Usage>(
    (feature, action) => {
      capture(config, feature, action)
    },
    [config],
  )
  const edit = useCallback(() => setOpen(true), [])
  function decide(value: boolean) {
    const saved = choose(config.distinctId, value)
    setFailed(!saved)
    setOpen(!saved)
  }
  return (
    <Preferences.Provider value={edit}>
      <UsageContext.Provider value={enabled ? usage : null}>
        {enabled && (
          <Suspense fallback={null}>
            <Pages config={config} />
          </Suspense>
        )}
        {children}
      </UsageContext.Provider>
      {(open || (choice === null && !dismissed)) && (
        <aside className={css.notice} aria-labelledby="usage-title">
          <h2 id="usage-title">Help improve Padel Labs</h2>
          <p>
            Allow PostHog to measure which pages and tools you use? We send your role and a coded account ID.
            We exclude names, email addresses, search text and recordings.
          </p>
          <p>Optional on this browser. Change this in your account menu.</p>
          {failed && <p role="alert">Analytics is off. Your browser blocked this preference.</p>}
          <div>
            <button type="button" className="ui-btn" data-variant="ghost" onClick={() => decide(false)}>
              {enabled ? 'Turn off' : 'Decline'}
            </button>
            <button type="button" className="ui-btn" data-variant="primary" onClick={() => decide(true)}>
              {enabled ? 'Keep enabled' : 'Allow analytics'}
            </button>
            {open && (
              <button
                type="button"
                className="ui-btn"
                data-variant="ghost"
                aria-label="Close analytics preferences"
                onClick={() => {
                  setOpen(false)
                  setDismissed(true)
                }}
              >
                ✕
              </button>
            )}
          </div>
        </aside>
      )}
    </Preferences.Provider>
  )
}
