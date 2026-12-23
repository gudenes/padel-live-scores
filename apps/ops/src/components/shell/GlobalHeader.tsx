'use client'
import { useState } from 'react'
import { useTheme } from './ThemeProvider'
import Link from 'next/link'
import {ScoutingNav} from './ScoutingNav'
import { HorizontalNav } from './HorizontalNav'
import { Icon } from '../IconSprite'
import { signOutAction } from '@/lib/actions/sign-out'
import AnalysisTasks from './AnalysisTasks'
import { CommandPalette } from './CommandPalette'

export function GlobalHeader({ userEmail = null, scoped = false, openSidebar, compact, toggleSidebar }: { compact?: boolean; toggleSidebar?: () => void; openSidebar?: () => void; userEmail?: string | null; scoped?: boolean }) {
  const { theme, toggle } = useTheme()
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const toggleLabel = compact ? 'Expand sidebar' : 'Collapse sidebar'
  const avatarLabel = userEmail ? userEmail.charAt(0).toUpperCase() : 'PL'
  return (
    <header className={scoped ? "gheader gheader--scoped" : "gheader"}>
      {openSidebar ? <button className="iconbtn side-open" aria-label="Open menu" type="button" onClick={openSidebar}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M3 5h18M3 12h18M3 19h18"/></svg>
      </button> : <>
      <Link className="dual-brand" href={scoped ? "/scouting" : "/today"} aria-label={scoped ? "Padel Labs · Matches" : "Padel Labs · Admin home"}>
        <img className="labs-wordmark" src="/brand/padellabs.png" alt="Padel Labs" width="156" height="42" />
      </Link>
      {scoped ? <ScoutingNav /> : <HorizontalNav />}
      </>}

      {toggleSidebar && (
        <button type="button" className="iconbtn side-toggle" onClick={toggleSidebar}
          aria-expanded={!compact} aria-controls="admin-sidebar" title={toggleLabel} aria-label={toggleLabel}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m12 5-5 5 5 5"/>
          </svg>
        </button>
      )}

      {!scoped && <label className="gsearch">
        <Icon id="search" />
        <input
          aria-label="Search admin"
          placeholder="Search players, matches…"
          readOnly
          onFocus={(e) => { e.currentTarget.blur(); window.dispatchEvent(new Event('ops:open-palette')) }}
          onClick={() => window.dispatchEvent(new Event('ops:open-palette'))}
        />
        <kbd>⌘K</kbd>
      </label>}

      <div className="gright">
        {!scoped&&<AnalysisTasks/>}
        <a className="iconbtn" href="/downloads/padel-nachos-scout-0.2.24.zip" download="padel-nachos-scout-0.2.24.zip" aria-label="Download scouting extension" title="Download Scout v0.2.24 · installation guide and Mac / Windows helpers">
          <Icon id="download" />
        </a>
        <span className="envpill"><span className="d" />{process.env.NEXT_PUBLIC_PADEL_SIDEBAR_PREVIEW === '1' ? 'Local' : 'Prod'}</span>
        <button className="iconbtn" onClick={toggle} aria-label="Toggle theme">
          <Icon id={theme === 'light' ? 'moon' : 'sun'} />
        </button>

        <div className="usermenu" onMouseLeave={() => setUserMenuOpen(false)}>
          <button
            className="avatar"
            aria-label="Open account menu"
            onClick={() => setUserMenuOpen(o => !o)}
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            title={userEmail ? `Signed in as ${userEmail}` : undefined}
          >
            {avatarLabel}
          </button>
          {userMenuOpen && (
            <div className="usermenudrop" role="menu">
              {userEmail && (
                <div className="um-h">
                  <span className="um-hl">Signed in as</span>
                  <span className="um-email">{userEmail}</span>
                </div>
              )}
              {scoped ? <Link href="/api/auth/signout" className="um-signout" role="menuitem"><Icon id="share" />Sign out</Link> : <form action={signOutAction}>
                <button type="submit" className="um-signout" role="menuitem">
                  <Icon id="share" />Sign out
                </button>
              </form>}
            </div>
          )}
        </div>
      </div>

      {!scoped && <CommandPalette />}
    </header>
  )
}
