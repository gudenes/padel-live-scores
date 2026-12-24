'use client'
import { createContext, useContext, useState, type ReactNode } from 'react'
import ScoutLive from './ScoutLive'
import BrandedSelect from '../../players/BrandedSelect'
import layout from './report.module.css'

const OpenLive = createContext<(() => void) | null>(null)
const workspaces = [
  { value: 'insights', label: 'Match insights', description: 'Review scores and performance' },
  { value: 'live', label: 'Scout live', description: 'Record points and shots' },
]

export function WorkspacePicker() {
  const openLive = useContext(OpenLive)
  if (!openLive) return <h1>Match insights</h1>
  return (
    <div className={layout.workspace}>
      <h1 className={layout.srOnly}>Match insights</h1>
      <BrandedSelect
        label="Match workspace"
        value="insights"
        options={workspaces}
        onChange={(value) => {
          if (value === 'live') openLive()
        }}
      />
    </div>
  )
}

export default function MatchWorkspace({
  children,
  matchId,
  enabled,
  localTest,
  manual = false,
  initialLive = false,
}: {
  children: ReactNode
  matchId: string
  enabled: boolean
  localTest: boolean
  manual?: boolean
  initialLive?: boolean
}) {
  const [live, setLive] = useState(initialLive)
  if (!enabled) return children
  return (
    <>
      <div hidden={live}>
        <OpenLive.Provider value={() => setLive(true)}>{children}</OpenLive.Provider>
      </div>
      {live && (
        <ScoutLive manual={manual} localTest={localTest} matchId={matchId} onExit={() => setLive(false)} />
      )}
    </>
  )
}
