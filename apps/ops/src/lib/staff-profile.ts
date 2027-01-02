import 'server-only'
import { cache } from 'react'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pgPool } from '@/lib/db'
import type { StaffUser } from './scouting-permissions'
import { displayName, type StaffProfile } from './staff-display-name'

const local = () => process.env.NODE_ENV !== 'production'
const file = (id: string) =>
  path.join(process.cwd(), '.local', 'staff-profiles', encodeURIComponent(id) + '.txt')

// Only memoize within the current server render, so a refresh sees the saved name.
const lookup = cache(async (id: string) => {
  try {
    if (local()) return displayName(await readFile(file(id), 'utf8'))
    const { rows } = await pgPool().query(
      'select display_name from public.scouting_staff_profiles where user_id=$1',
      [id],
    )
    return displayName(rows[0]?.display_name)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      console.warn('Workspace display name unavailable.')
    return ''
  }
})

export async function staffProfile(
  user: StaffUser & { name?: string | null },
): Promise<StaffProfile | undefined> {
  const role = user.isOperator
    ? 'Administrator'
    : user.isScouter
      ? 'Scouter'
      : user.isViewer
        ? 'Viewer'
        : null
  if (!role || !user.id) return
  return { account: user.id, name: (await lookup(user.id)) || displayName(user.name), role }
}

export async function saveDisplayName(id: string, name: string) {
  if (local()) {
    const target = file(id)
    await mkdir(path.dirname(target), { recursive: true })
    const tmp = target + '.' + randomUUID()
    await writeFile(tmp, name, { mode: 0o600 })
    await rename(tmp, target)
    return
  }
  await pgPool().query(
    'insert into public.scouting_staff_profiles (user_id,display_name) values ($1,$2) on conflict (user_id) do update set display_name=excluded.display_name',
    [id, name],
  )
}
