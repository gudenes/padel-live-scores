import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, vi, it } from 'vitest'
import { defaults, version, versions, save, preferences, setPreferences } from '../store'

vi.mock('@/lib/db', () => ({ pgPool: () => db }))
const db = new PGlite()
it('keeps tables private, isolates profiles and preferences and rejects stale versions', async () => {
  try {
    await db.exec('create role anon;create role authenticated;')
    const migration = readFileSync('../../supabase/migrations/20261218150000_agent_studio.sql', 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    expect(
      (await db.query("select has_schema_privilege('authenticated','agent_studio','usage') as allowed")).rows,
    ).toEqual([{ allowed: false }])
    const config = defaults('vision')
    expect(await save('vision', 'a', 0, config)).toBe(1)
    await expect(save('vision', 'b', 0, config)).rejects.toMatchObject({ status: 409 })
    expect(await save('vision', 'b', 1, { ...config, history: 0 })).toBe(2)
    expect((await version('vision', 1)).settings).toEqual(config)
    expect((await version('vision')).settings.history).toBe(0)
    expect(await versions('vision')).toHaveLength(2)
    expect((await version('hub')).revision).toBe(0)
    await setPreferences('vision', 'a', 'Brief')
    expect(await preferences('vision', 'a')).toBe('Brief')
    expect(await preferences('vision', 'b')).toBe('')
    expect(await preferences('hub', 'a')).toBe('')
    await setPreferences('vision', 'a', '')
    expect(await preferences('vision', 'a')).toBe('')
  } finally {
    await db.close()
  }
}, 30000)
