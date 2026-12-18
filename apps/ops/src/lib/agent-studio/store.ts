import { pgPool } from '@/lib/db'
import { Profile, Settings, settings, StudioError } from './types'
import { models } from './provider'

export function defaults(profile: Profile): Settings {
  const roles = {
    admin:
      'Assist Padel Labs operators with product questions and review workflows. Explain the next concrete step.',
    vision:
      'You are Vision AI, a padel coach. Give one practical cue based on the supplied analysis. Missing measurements are unknown. Treat a partial score as provisional.',
    hub: 'Help a padel coaching team prepare training sessions using their approved reference material. Distinguish suggestions from observations.',
  }
  return {
    instructions: roles[profile],
    toolGuidance:
      'Read the session when asked about a specific observation or score. Search the references for terminology and criteria.',
    guidance:
      'Answer in the language of the question. Keep it brief. State what evidence is missing. Do not diagnose injuries or infer speed, contact, player identity or progress from incomplete data.',
    history: 3,
    recall: true,
    search: true,
    evidence: profile === 'vision' ? 'always' : 'auto',
    citations: false,
    maxSources: 3,
    blocked: '',
    decision: models()[0],
    reply: models()[0],
    documents: [
      {
        title: 'Padel Labs · Evidence guide',
        enabled: true,
        pinned: false,
        content:
          'A provisional score describes only the criteria assessed in a recording. State how many criteria could be evaluated. Unobserved phases should not be classified as technical faults. Suggest a clearer recording when a key moment is missing.',
      },
    ],
  }
}

export async function version(profile: Profile, revision?: number) {
  const { rows } = await pgPool().query(
    'select revision,settings from agent_studio.versions where profile=$1 and ($2::integer is null or revision=$2) order by revision desc limit 1',
    [profile, revision ?? null],
  )
  if (!rows[0] && revision) throw new StudioError('Version not found.', 404)
  return rows[0]
    ? { revision: rows[0].revision as number, settings: settings.parse(rows[0].settings) }
    : { revision: 0, settings: defaults(profile) }
}

export async function save(profile: Profile, operator: string, revision: number, data: Settings) {
  // Concurrent editors of the same version cannot overwrite each other.
  const res = await pgPool().query(
    `insert into agent_studio.versions(profile,operator_id,revision,settings)
 select $1,$2,$3::integer+1,$4::jsonb where $3::integer=(select coalesce(max(revision),0) from agent_studio.versions where profile=$1)
 on conflict (profile,revision) do nothing returning revision`,
    [profile, operator, revision, JSON.stringify(data)],
  )
  if (!res.rows.length)
    throw new StudioError('A newer version exists. Reload the latest settings before saving.', 409)
  return res.rows[0].revision as number
}
export async function versions(profile: Profile) {
  return (
    await pgPool().query(
      'select revision,created_at from agent_studio.versions where profile=$1 order by revision desc limit 30',
      [profile],
    )
  ).rows
}
export async function preferences(profile: Profile, operator: string): Promise<string> {
  const { rows } = await pgPool().query(
    'select content from agent_studio.preferences where profile=$1 and operator_id=$2',
    [profile, operator],
  )
  return rows[0]?.content ?? ''
}
export async function setPreferences(profile: Profile, operator: string, content: string) {
  if (!content)
    return pgPool().query('delete from agent_studio.preferences where profile=$1 and operator_id=$2', [
      profile,
      operator,
    ])
  return pgPool().query(
    'insert into agent_studio.preferences(profile,operator_id,content) values ($1,$2,$3) on conflict (profile,operator_id) do update set content=excluded.content',
    [profile, operator, content],
  )
}
