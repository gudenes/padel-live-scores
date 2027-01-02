'use client'
import SidebarBrand from './SidebarBrand'
import ContextHint from '../ContextHint'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Icon } from '../IconSprite'
import { activeDestination, GROUPS, tournamentLinks } from './navigation'
import { usePendingCounts } from './usePendingCounts'
import MethodologyGuide from '../scouting/MethodologyGuide'

const hints: Record<string, string> = {
  'Scouting Office': 'See the live scouting and LabVision desks.',
  Home: 'Track scouting projects and see what’s new.',
  Today: 'Check today’s schedule and results.',
  Players: 'Explore rankings, compare players and choose your metrics.',
  'Shot Explorer': 'Find shots by player, shot type or outcome and replay the rally.',
  Matches: 'Browse scores, scouting reports and match video.',
  Methodology: 'Learn how we count shots and calculate player impact.',
  'Lab Vision': 'Review video analysis and tracking sessions.',
  Tournaments: 'Explore events, draws and tournament schedules.',
  Operations: 'Manage access, odds and scouting methodology.',
  'Prediction market': 'Review markets, predictions and results.',
  Catalogs: 'Look up player records and reference data.',
  Content: 'Manage published stories and media.',
  System: 'Check service health and background activity.',
}

type Item = (typeof GROUPS)[number]['items'][number]
const items = GROUPS.flatMap((group) => group.items)
const item = (href: string) => items.find((entry) => entry.href === href)!
const playersLink = { href: '/scouting/players', label: 'Players', icon: 'users' }
const matchesLink = { href: '/scouting?view=all', label: 'Matches', icon: 'list' }
const explorerLink = { href: '/scouting/shot-explorer', label: 'Shot Explorer', icon: 'film' }
const scouting = [playersLink, matchesLink, explorerLink]
const section = (name: string) => GROUPS.find((g) => g.label === name)?.items ?? []
const groups = [
  { label: 'Tournaments', icon: 'flag', items: tournamentLinks },
  {
    label: 'Operations',
    icon: 'odds',
    items: [
      item('/growth'),
      item('/odds'),
      item('/team-access'),
      item('/mcp-access'),
      item('/scouting/methodology'),
    ],
  },
  { label: 'Prediction market', icon: 'play', items: section('Play · Prediction Market') },
  { label: 'Catalogs', icon: 'grid', items: section('Catalogs') },
  { label: 'Content', icon: 'doc', items: section('Content') },
  { label: 'System', icon: 'server', items: section('System') },
]

function Workspace({ compact, expand, close }: { compact: boolean; expand: () => void; close: () => void }) {
  const path = usePathname()
  const active = activeDestination(path)
  const counts = usePendingCounts()
  const belongs = (entry: Item) =>
    entry.href === active || entry.children?.some((child) => child.href === active && active !== '/today')
  const current = groups.find((group) => group.items.some(belongs))?.label
  const [chosen, setChosen] = useState<{ path: string; label?: string }>()
  const opened = chosen?.path === path ? chosen.label : current
  return (
    <>
      <div className="side-caption">Workspace</div>
      {groups.map(({ label, icon, items }, index) => {
        const open = !compact && label === opened
        const count = items.reduce((sum, entry) => sum + (counts[entry.href] || 0), 0)
        return (
          <div key={label}>
            <button
              type="button"
              className="ui-btn side-row"
              data-variant="ghost"
              aria-label={label}
              aria-expanded={open}
              aria-controls={'side-section-' + index}
              data-selected={current === label}
              onClick={() => {
                if (compact) expand()
                setChosen({ path, label: open ? undefined : label })
              }}
            >
              {compact && <ContextHint side label={label} text={hints[label]} />}
              <Icon id={icon} />
              <span className="side-text">{label}</span>
              {!!count && !open && <span className="side-count">{count}</span>}
              <svg
                className="side-caret"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <path d="m6 3.5 4.5 4.5L6 12.5" />
              </svg>
            </button>
            <div className="side-links" hidden={!open} id={'side-section-' + index}>
              {items.map((entry) => (
                <div key={entry.href}>
                  <Link
                    prefetch={false}
                    href={entry.href}
                    onClick={close}
                    aria-current={active === entry.href ? 'page' : undefined}
                  >
                    {entry.href === '/players' ? 'Player catalog' : entry.label}
                    {!!counts[entry.href] && <span className="side-count">{counts[entry.href]}</span>}
                  </Link>
                  {entry.children?.map((child) => (
                    <Link
                      key={child.href}
                      className="side-child"
                      href={child.href}
                      prefetch={false}
                      onClick={close}
                    >
                      {child.label}
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </>
  )
}

export function Sidebar({
  scoped,
  showHome,
  compact,
  toggle,
  close,
  mobile,
}: {
  showHome: boolean
  scoped: boolean
  compact: boolean
  toggle: () => void
  close: () => void
  mobile: boolean
}) {
  const path = usePathname()
  const players = path.startsWith('/scouting/players')
  const matches = path !== '/scouting/home' && path.startsWith('/scouting') && !players && path !== explorerLink.href && !path.startsWith('/scouting/methodology')
  const primary = [...(showHome ? [{ href: '/scouting/home', label: 'Home', icon: 'home' }] : []), ...(scoped ? scouting : [item('/today'), ...scouting, item('/lab-vision'), item('/office')])]
  return (
    <nav
      id="admin-sidebar"
      className="side-menu"
      aria-label={scoped ? 'Scouting navigation' : 'Main navigation'}
      data-compact={compact}
    >
      <div className="side-head">
        <SidebarBrand compact={compact} />
        {mobile && (
          <button className="iconbtn" type="button" aria-label="Close menu" onClick={close}>
            ✕
          </button>
        )}
      </div>
      <div className="side-scroll">
        <div className="side-caption">Main menu</div>
        {primary.map((entry) => {
          const selected =
            entry.href === playersLink.href
              ? players
              : entry.href === matchesLink.href
                ? matches
                : path === entry.href || path.startsWith(entry.href + '/')
          return (
            <Link
              key={entry.href}
              prefetch={false}
              className="side-row"
              href={entry.href}
              onClick={close}
              aria-label={entry.label}
              aria-current={selected ? 'page' : undefined}
            >
              {compact && <ContextHint side label={entry.label} text={hints[entry.label]} />}
              <Icon id={entry.icon} />
              <span className="side-text">{entry.label}</span>
            </Link>
          )
        })}
        {scoped ? (
          <div className="side-guide">
            <MethodologyGuide
              label={
                <>
                  {compact && <ContextHint side label="Methodology" text={hints.Methodology} />}
                  <Icon id="doc" />
                  <span className="side-text side-method">Methodology</span>
                </>
              }
            />
          </div>
        ) : (
          <Workspace compact={compact} expand={toggle} close={close} />
        )}
      </div>
    </nav>
  )
}
