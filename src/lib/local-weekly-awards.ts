import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

/** Explicit local confirmations. Never read or publish these in production. */
export async function readLocalWeeklyAwards(): Promise<unknown> {
  if (process.env.NODE_ENV !== 'development') return []
  try {
    return JSON.parse(await readFile(path.join(process.cwd(), '.local/play-weekly-awards.json'), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw new Error('local_weekly_awards_invalid')
  }
}
