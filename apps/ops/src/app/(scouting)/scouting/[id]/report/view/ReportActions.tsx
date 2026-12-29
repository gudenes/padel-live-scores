'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { DownloadSimple, CaretDown, OverlaySettings } from './Icons'
import layout from '../report.module.css'
export function ReportActions({
  settings,
  resumeAction,
  shareAction,
  loading,
  scope,
  canExport,
  hasScout,
  hasPbp,
  onCoverage,
  onRefresh,
  onJson,
  onAllCsv,
  onPerformanceCsv,
  onScoutCsv,
  onPbpCsv,
}: {
  settings?: ReactNode
  resumeAction?: ReactNode
  shareAction?: ReactNode
  loading: boolean
  scope: string
  canExport: boolean
  hasScout: boolean
  hasPbp: boolean
  onCoverage?: () => void
  onRefresh: () => void
  onJson: () => void
  onAllCsv?: () => void
  onPerformanceCsv?: () => void
  onScoutCsv: () => void
  onPbpCsv: () => void
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  const options = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: PointerEvent) => {
      for (const el of [menu.current, options.current])
        if (el?.open && !el.contains(event.target as Node)) el.open = false
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  const run = (action: () => void) => {
    action()
    if (menu.current) menu.current.open = false
  }
  return (
    <div className={layout.headerActions}>
      {resumeAction}
      <details
        name="match-actions"
        ref={options}
        className={layout.exportMenu}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && options.current?.open && !options.current.querySelector('dialog[open]')) {
            options.current.open = false
            options.current.querySelector('summary')?.focus()
          }
        }}
      >
        <summary
          role="button"
          className="ui-btn"
          data-size="sm"
          data-variant="ghost"
          aria-label="Report settings"
          title="Report settings"
        >
          <OverlaySettings size={18} />
        </summary>
        <div className={layout.exportOptions + ' ' + layout.settings}>
          {settings}
          {onCoverage && (
            <Button
              size="sm"
              variant="ghost"
              aria-haspopup="dialog"
              onClick={() => {
                if (options.current) {
                  options.current.open = false
                  options.current.querySelector('summary')?.focus()
                }
                onCoverage()
              }}
            >
              Data coverage
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (options.current) options.current.open = false
              onRefresh()
            }}
            disabled={loading}
          >
            Refresh server copy
          </Button>
        </div>
      </details>
      {shareAction}
      <details
        name="match-actions"
        ref={menu}
        className={layout.exportMenu}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && menu.current) {
            menu.current.open = false
            menu.current.querySelector('summary')?.focus()
          }
        }}
      >
        <summary
          role="button"
          className="ui-btn"
          data-variant="primary"
          data-size="sm"
          aria-label="Export match data"
        >
          <DownloadSimple size={18} />
          Export
          <CaretDown size={14} />
        </summary>
        <div className={layout.exportOptions}>
          <strong>Export match data</strong>
          <span>{scope === 'all' ? 'Full match' : 'Set ' + scope} selected</span>
          <Button variant="ghost" size="sm" disabled={!canExport} onClick={() => run(onJson)}>
            All match data (JSON)
          </Button>
          {onAllCsv && (
            <Button variant="ghost" size="sm" disabled={!canExport} onClick={() => run(onAllCsv)}>
              All match data (CSV)
            </Button>
          )}
          {onPerformanceCsv && (
            <Button variant="ghost" size="sm" onClick={() => run(onPerformanceCsv)}>
              Player performance (CSV)
            </Button>
          )}
          <Button variant="ghost" size="sm" disabled={!hasScout} onClick={() => run(onScoutCsv)}>
            Scouted points (CSV)
          </Button>
          {!hasScout && <small>Unavailable — match not scouted</small>}
          <Button variant="ghost" size="sm" disabled={!hasPbp} onClick={() => run(onPbpCsv)}>
            Official PBP (CSV)
          </Button>
          {!hasPbp && <small>No PBP data available</small>}
          <small>
            All match data includes scouting, published tracking and shot mapping, regardless of selected set.
            {onPerformanceCsv && 'Player performance includes Match Snapshot and Shot Mix where tracked. '}
            Player and point CSVs use the selected set.
          </small>
        </div>
      </details>
    </div>
  )
}
