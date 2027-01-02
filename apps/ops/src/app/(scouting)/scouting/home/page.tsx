import { staffProfile } from '@/lib/staff-profile'
import { projectDescription, projectDetails } from './project-summary'
import { directoryStats } from './directory'
import { captureStats } from './capture'
import { catalog } from './catalog'
import { libraryStats } from './library-stats'
import { snapshot } from './snapshot'
import type { Snapshot } from './briefing'
import { Quality } from './Quality'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { scoutingSession } from '@/lib/scouting/request-session'
import { canScout } from '@/lib/scouting-permissions'
import { pgPool } from '@/lib/db'
import { listProjects } from '@/lib/scouting/projects/store'
import { projectProgress } from '@/lib/scouting/projects/data'
import { describeRule } from '@/lib/scouting/projects/rules'
import { Home, type ProjectSummary } from './Home'
import { HomeWelcome } from './HomeWelcome'
import css from './home.module.css'

export const metadata = { title: 'Home · Padel Labs' }
export const dynamic = 'force-dynamic'

async function Workspace({ userId, operator }: { userId: string; operator: boolean }) {
  const directory = directoryStats(pgPool()).catch(() => null)
  const capture = captureStats(pgPool()).catch(() => null)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date())
  const library = libraryStats(pgPool()).catch(() => null)
  let projects: ProjectSummary[] | null = null
  let quality = null
  let overview: Snapshot | null = null
  try {
    const visible = await listProjects(userId)
    // Limit Home to four recent projects accessible to this user.
    const recent = await Promise.all(
      visible
        .slice(-4)
        .reverse()
        .map(async (project) => {
          const summary = {
            id: project.id,
            name: project.name,
            description: projectDescription(project, describeRule),
            upcoming:
              project.rules.length > 0 &&
              (project.match === 'all'
                ? project.rules.some((rule) => rule.field === 'from' && rule.value > today)
                : project.rules.every((rule) => rule.field === 'from' && rule.value > today)),
            scope: project.rules.map(describeRule).join(project.match === 'all' ? ' · ' : ' or '),
            access: project.shared ? 'Shared with you' : project.shares?.length ? 'Shared' : '',
          }
          try {
            const { counts, states, rows } = await projectProgress(pgPool(), project)
            return { ...summary, counts, states, details: projectDetails(rows, states) }
          } catch {
            return { ...summary, details: undefined, counts: null, states: null }
          }
        }),
    )
    projects = recent.map(({ id, name, scope, access, counts, upcoming, description, details }) => ({
      id,
      name,
      scope,
      access,
      counts,
      upcoming,
      description,
      details,
    }))
    const groups = recent.flatMap((p) => (p.states ? [{ name: p.name, states: p.states }] : []))
    if (groups.length && groups.length === recent.length) {
      overview = await snapshot(pgPool(), groups)
      // Match Detail restricts quality evidence to operators. Only pass aggregates to the client.
      if (operator && overview.completed) {
        const completed = groups.map((g) => ({
          name: g.name,
          ids: [...g.states].filter(([, state]) => state === 'completed').map(([id]) => id),
        }))
        quality = (
          <Suspense
            key="quality"
            fallback={
              <article className={css.quality}>
                <h2>Avg. data quality</h2>
                <p role="status">Checking reports…</p>
              </article>
            }
          >
            <Quality groups={completed} />
          </Suspense>
        )
      }
    }
  } catch {
    // The rest of Home remains usable during a project storage outage.
  }
  return (
    <Home
      directory={await directory}
      capture={await capture}
      catalog={catalog}
      library={await library}
      projects={projects}
      overview={overview}
      quality={quality}
    />
  )
}

export default async function Page() {
  const user = (await scoutingSession())?.user
  if (!user?.id) redirect('/login')
  if (!canScout(user)) redirect('/scouting')
  const name = (await staffProfile(user))?.name.split(' ')[0] || undefined
  return (
    <div className={css.page}>
      <HomeWelcome
        key={user.id}
        account={user.id}
        name={name}
        role={user.isOperator ? 'Administrator' : 'Scouter'}
      />
      <header className={css.heading}>
        <h1>Welcome back{name ? ', ' + name : ''}</h1>
      </header>
      <Suspense fallback={<Home loading projects={[]} />}>
        <Workspace userId={user.id} operator={!!user.isOperator} />
      </Suspense>
    </div>
  )
}
