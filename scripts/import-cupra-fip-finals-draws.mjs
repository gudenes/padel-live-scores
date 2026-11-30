/** One-shot import of the visually verified official PDF brackets.
 * node --env-file=/path/to/.env.local scripts/import-cupra-fip-finals-draws.mjs [--apply]
 * Defaults to dry-run. Does not invent widget IDs, results or start times.
 * Later rounds are rendered as TBD by buildBracket until real matches arrive.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const fixture = JSON.parse(readFileSync(new URL('./data/cupra-fip-finals-2026-draws.json', import.meta.url)))
const normalize = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const stableId = key => {
  const h = createHash('sha256').update(key).digest('hex')
  return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`
}
export function buildImport(entries) {
  const draws = [], matches = []
  for (const category of ['men', 'women']) {
    const players = new Map()
    for (const e of entries.filter(e => e.category === category)) {
      for (const n of [1, 2]) {
        const name = e[`player${n}_name`], id = e[`player${n}_id`]
        if (!name || !id) continue
        const key = normalize(name)
        if (players.has(key) && players.get(key).id !== id) throw new Error(`Ambiguous player: ${name}`)
        players.set(key, { id, name, country: e[`player${n}_country`] })
      }
    }
    const seen = new Set()
    const teams = fixture[category].map(([n1, n2, seed = null, marker = null], i) => {
      const p1 = players.get(normalize(n1)), p2 = players.get(normalize(n2))
      if (!p1 || !p2) throw new Error(`Unresolved ${category} pair ${i + 1}: ${n1} / ${n2}`)
      for (const p of [p1, p2]) {
        if (seen.has(p.id)) throw new Error(`Repeated player: ${p.name}`)
        seen.add(p.id)
      }
      const row = { tournament_id: fixture.tournamentId, category, draw_position: i + 1,
        round: 'R16', seed, marker, player1_id: p1.id, player2_id: p2.id,
        player1_name: p1.name, player2_name: p2.name, player1_country: p1.country, player2_country: p2.country }
      draws.push(row)
      return row
    })
    if (teams.length !== 16 || seen.size !== 32) throw new Error(`Invalid ${category} draw size`)
    for (let i = 0; i < teams.length; i += 2) {
      const a = teams[i], b = teams[i + 1]
      const external_id = `manual:fip-finals-2026:${category}:R16:${String(i / 2 + 1).padStart(2, '0')}`
      matches.push({ id: stableId(external_id), external_id, tournament_id: fixture.tournamentId,
        category, round: 'R16', round_canonical: 'R16', status: 'scheduled', last_updated_by: 'manual',
        pair1_player1_id: a.player1_id, pair1_player2_id: a.player2_id,
        pair2_player1_id: b.player1_id, pair2_player2_id: b.player2_id,
        pair1_seed: a.seed, pair2_seed: b.seed,
        raw_payload: { source: 'official_fip_pdf', url: fixture.sources[category], released_on: fixture.releasedOn, draw_position: i / 2 + 1 } })
    }
  }
  return { matches, draws }
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY
  if (!url || !key) throw new Error('Supabase environment missing')
  async function request(table, query, method = 'GET', body) {
    const response = await fetch(`${url}/rest/v1/${table}?${query}`, { method,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: body === undefined ? undefined : JSON.stringify(body) })
    if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`)
    return response.json()
  }
  const filter = `tournament_id=eq.${fixture.tournamentId}`
  const entries = await request('tournament_entries', `${filter}&select=*`)
  const plan = buildImport(entries)
  const before = { matches: await request('matches', `${filter}&select=*`), draws: await request('tournament_draws', `${filter}&select=*`) }
  // Refuse conflicting/later data. A retry may only fill missing records from this import.
  for (const row of before.matches) {
    const expected = plan.matches.find(m => m.id === row.id)
    if (!expected || Object.entries(expected).some(([k,v]) => k !== 'raw_payload' && row[k] !== v)) throw new Error(`Existing match changed; review before import: ${row.id}`)
  }
  for (const row of before.draws) {
    const expected = plan.draws.find(d => d.category === row.category && d.draw_position === row.draw_position)
    if (!expected || Object.entries(expected).some(([k,v]) => row[k] !== v)) throw new Error(`Existing draw changed: ${row.id}`)
  }
  const missingMatches = plan.matches.filter(m => !before.matches.some(r => r.id === m.id))
  const missingDraws = plan.draws.filter(d => !before.draws.some(r => r.category === d.category && r.draw_position === d.draw_position))
  console.log(JSON.stringify({ mode: process.argv.includes('--apply') ? 'apply' : 'dry-run', matchesToInsert: missingMatches.length, pairsToInsert: missingDraws.length, plan }, null, 2))
  if (!process.argv.includes('--apply')) return
  // Backup outside the repo; refuse to overwrite a previous backup.
  const backup = process.env.IMPORT_BACKUP_PATH
  if (!backup) throw new Error('Set IMPORT_BACKUP_PATH to a new audit backup file')
  writeFileSync(backup, JSON.stringify({ before, plan }, null, 2), { flag: 'wx' })
  if (missingDraws.length) await request('tournament_draws', '', 'POST', missingDraws)
  if (missingMatches.length) await request('matches', '', 'POST', missingMatches)
  const afterMatches = await request('matches', `${filter}&select=*`)
  const afterDraws = await request('tournament_draws', `${filter}&select=*`)
  if (afterMatches.length !== 16 || afterDraws.length !== 32) throw new Error('Unexpected counts after import')
  console.log('Verified: 16 R16 matches, 32 pairs, 64 linked player slots across both draws.')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
