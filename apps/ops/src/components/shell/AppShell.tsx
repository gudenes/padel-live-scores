'use client'
import type { StaffProfile } from '@/lib/staff-display-name'
import { useRef, useState, useSyncExternalStore } from 'react'
import { ThemeProvider } from './ThemeProvider'
import { BrandProvider } from './BrandProvider'
import { GlobalHeader } from './GlobalHeader'
import { Sidebar } from './Sidebar'
import { IconSprite } from '../IconSprite'
import './shell.css'
import './sidebar.css'

const key = 'padel.sidebar.compact'
const mobileQuery = '(max-width: 960px)'
const serverDefault = () => false
function subscribeViewport(update: () => void) {
  const query = window.matchMedia(mobileQuery)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}
function subscribePreference(update: () => void) {
  window.addEventListener('storage', update)
  window.addEventListener(key, update)
  return () => {
    window.removeEventListener('storage', update)
    window.removeEventListener(key, update)
  }
}
function readPreference() {
  try { return localStorage.getItem(key) === '1' } catch { return false }
}

export function AppShell({ children, userEmail = null, profile, scoped = false, showHome = !scoped }: { children: React.ReactNode; userEmail?: string | null; profile?: StaffProfile; scoped?: boolean; showHome?: boolean }) {
  const saved = useSyncExternalStore(subscribePreference, readPreference, serverDefault)
  const [temporary, setTemporary] = useState<boolean>()
  const compact = temporary ?? saved
  const mobile = useSyncExternalStore(subscribeViewport, () => window.matchMedia(mobileQuery).matches, serverDefault)
  const drawer = useRef<HTMLDialogElement>(null)
  const toggle = () => {
    try {
      localStorage.setItem(key, compact ? '0' : '1')
      setTemporary(undefined)
      window.dispatchEvent(new Event(key))
    } catch {
      setTemporary(!compact)
    }
  }
  const menu = <Sidebar showHome={showHome} scoped={scoped} compact={compact && !mobile} toggle={toggle} mobile={mobile} close={() => drawer.current?.close()}/>
  return (
    <ThemeProvider>
      <BrandProvider>
        <IconSprite />
        <div className="app side-app">
          {mobile ? <dialog className="side-drawer" aria-label="Navigation" ref={drawer}
            onClick={event => { if (event.target === drawer.current) drawer.current?.close() }}>{menu}</dialog> : menu}
          <div className="side-body">
            <GlobalHeader profile={profile} userEmail={userEmail} scoped={scoped} openSidebar={() => drawer.current?.showModal()} compact={compact} toggleSidebar={toggle}/>
            <div className="shell">
              <main className="main">{children}</main>
            </div>
          </div>
        </div>
      </BrandProvider>
    </ThemeProvider>
  )
}
