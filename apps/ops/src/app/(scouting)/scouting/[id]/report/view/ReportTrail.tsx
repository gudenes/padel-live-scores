'use client'
import Link from 'next/link'
import { ScoutingBackLink } from '@/components/scouting/ScoutingNavigation'
import { tournamentMatchesHref } from '@/lib/scouting/navigation'
import { WorkspacePicker } from '../MatchWorkspace'
import { ArrowLeft, CheckCircle } from './Icons'
import layout from '../report.module.css'

export default function ReportTrail({
  tournament,
  manual,
  status,
  finished,
}: {
  tournament?: string | null
  manual: boolean
  status: string
  finished?: boolean
}) {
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
      {status && (
        <span className={layout.status} data-finished={!!finished}>
          {finished && <CheckCircle size={13} />}
          {status}
        </span>
      )}
    </div>
  )
}
