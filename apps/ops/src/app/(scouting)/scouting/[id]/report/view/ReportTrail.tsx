'use client'
import Link from 'next/link'
import { ScoutingBackLink } from '@/components/scouting/ScoutingNavigation'
import type { UltraVersion } from '@/lib/scouting/scout-version'
import { tournamentMatchesHref } from '@/lib/scouting/navigation'
import { WorkspacePicker } from '../MatchWorkspace'
import { Button } from '@/components/ui'
import { ArrowLeft, CheckCircle, CaretDown } from './Icons'
import layout from '../report.module.css'

export default function ReportTrail({
  tournament,
  manual,
  status,
  finished,
  onQuality,
  ultraVersion,
}: {
  tournament?: string | null
  manual: boolean
  status: string
  finished?: boolean
  onQuality?: () => void
  ultraVersion?: UltraVersion
}) {
  const version = finished && !manual && ultraVersion ? 'Ultra ' + ultraVersion : ''
  const badge = version && <span className={layout.scoutVersion}>{version}</span>
  const href = manual ? null : tournamentMatchesHref(null, tournament)
  const label = tournament || (manual ? 'Private match' : 'Match')
  return (
    <div className={layout.intro}>
      <ScoutingBackLink className={'ui-btn ' + layout.back}>
        <ArrowLeft size={17} />
      </ScoutingBackLink>
      <nav aria-label="Breadcrumb" className={layout.trail}>
        <Link href="/scouting?view=all">Matches</Link>
        <span aria-hidden="true">/</span>
        {href ? (
          <Link href={href} title={label}>
            {label}
          </Link>
        ) : (
          <span title={label}>{label}</span>
        )}
        <span aria-hidden="true">/</span>
        <div aria-current="page">
          <WorkspacePicker />
        </div>
      </nav>
      {status && onQuality ? (
        <Button size="sm" type="button" aria-haspopup="dialog" aria-label={[status, version, 'View data quality'].filter(Boolean).join(' · ')}
          title="View data quality" onClick={onQuality}>
          {finished && <CheckCircle size={15} className={layout.qualityCheck} />}
          {status}{badge}
          <CaretDown size={13} />
        </Button>
      ) : status && (
        <span className={layout.status} data-versioned={!!version} data-finished={!!finished}>
          {finished && <CheckCircle size={13} />}
          {status}{badge}
        </span>
      )}
    </div>
  )
}
