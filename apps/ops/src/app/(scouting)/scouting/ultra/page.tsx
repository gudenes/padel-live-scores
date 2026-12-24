import Link from 'next/link'
import { redirect } from 'next/navigation'
import { scoutingSession } from '@/lib/scouting/request-session'
import { canViewReports } from '@/lib/scouting-permissions'
import { researchIndex } from '@/lib/lab-vision/ultra/research'
import { Pill } from '@/components/ui'
import layout from '../[id]/report/report.module.css'
import css from '../[id]/report/comparison.module.css'
export const metadata = { title: 'Ultra reports · Padel Labs' }
export const dynamic = 'force-dynamic'
export default async function Page() {
  const user = (await scoutingSession())?.user
  if (!user?.id || !canViewReports(user)) redirect('/login')
  const rows = await researchIndex().catch(() => null)
  return (
    <main className={layout.page}>
      <header className={layout.header}>
        <div>
          <Link href="/scouting">← Matches</Link>
          <h1>LabVision Ultra 1.4</h1>
        </div>
      </header>
      <section className={css.box}>
        <h2>Research reports</h2>
        <p>
          These video readings are separate from official scouts and player statistics. Flagged points remain
          outside player totals until a revised report is verified.
        </p>
        {rows ? (
          <div className={css.kpis}>
            {[
              ['Matches', rows.length],
              ['Complete', rows.filter((r) => !r.held.length).length],
              ['Open decisions', rows.reduce((n, r) => n + r.open, 0)],
              ['Points', rows.reduce((n, r) => n + r.points, 0)],
            ].map(([label, n]) => (
              <div key={label}>
                {label}
                <strong>{n}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p role="alert">Reports could not be loaded. Try again shortly.</p>
        )}
      </section>
      {rows?.length === 0 && <p>No research reports have been published.</p>}
      {rows?.map((r) => (
        <section className={css.box} key={r.id}>
          <div className={css.line}>
            <Pill tone={r.held.length ? 'warn' : 'lime'}>
              {r.open ? r.open + ' to review' : r.held.length ? 'Reviewed · revision pending' : 'Complete'}
            </Pill>
            <strong>
              {r.event} · {r.round}
              {r.provisional ? ' · Provisional' : ''}
            </strong>
          </div>
          <h2>
            {r.names.slice(0, 2).join(' / ')} vs {r.names.slice(2).join(' / ')}
          </h2>
          <div className={css.line}>
            <strong>{r.sets.map((t) => t.a + '–' + t.b).join(' · ')}</strong>
            <span>
              {r.points} points · {r.contacts.toLocaleString('en-US')} contacts
            </span>
            <Link
              className="ui-btn"
              data-variant={r.open ? 'primary' : 'secondary'}
              data-size="sm"
              prefetch={false}
              href={'/scouting/' + r.id + '/report?tab=research'}
            >
              {r.open && user.isOperator ? 'Review points' : 'Open report'}
            </Link>
          </div>
        </section>
      ))}
    </main>
  )
}
