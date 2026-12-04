export const datasetLevels = ['unknown', 'beginner', 'intermediate', 'advanced', 'professional'] as const
export const datasetGenders = ['unknown', 'men', 'women', 'mixed'] as const
export type DatasetLevel = typeof datasetLevels[number]
export type DatasetGender = typeof datasetGenders[number]
export type MetadataSource = 'match' | 'players' | 'tournament' | 'operator' | 'unknown' | 'conflict'
export type DatasetMetadata = {
  version: 'match-context-v1'
  gender: DatasetGender
  level: DatasetLevel
  genderSource: MetadataSource
  levelSource: MetadataSource
  genderReason: string
  levelReason: string
  tournamentId: string | null
  tournamentName: string | null
  competitionTier: string | null
  playerIds: string[]
  resolvedAt: string
  override?: {by: string; at: string; reason: string; previousGender: DatasetGender; previousLevel: DatasetLevel}
}
type PlayerContext = {id?: string | null; category?: string | null; ranking?: number | string | null}
export type MatchMetadataContext = {
  match_category?: string | null
  tournament_id?: string | null
  tournament_name?: string | null
  tournament_level?: string | null
  roster?: PlayerContext[] | null
}
const professionalTiers = new Set(['major','p1','p2','finals','fip_platinum','fip_gold','fip_silver','fip_bronze','fip_finals','fip_championship','fip_star','fip_rise','fip_promotion'])
const gender = (value: unknown): DatasetGender => datasetGenders.includes(value as DatasetGender) ? value as DatasetGender : 'unknown'

/** Use recorded competition/roster data only. No inference from names or video. */
export function resolveDatasetMetadata(context: MatchMetadataContext, resolvedAt = new Date().toISOString()): DatasetMetadata {
  const roster = Array.isArray(context.roster) ? context.roster : []
  const completeRoster = roster.length === 4 && roster.every(p => !!p.id) && new Set(roster.map(p=>p.id)).size === 4
  const categories = roster.map(p=>gender(p.category))
  const completeGender = completeRoster && categories.every(c=>c === 'men' || c === 'women')
  const rosterGender: DatasetGender = completeGender ? new Set(categories).size === 1 ? categories[0] : 'mixed' : 'unknown'
  const matchGender = gender(context.match_category)
  const conflict = matchGender !== 'unknown' && (completeGender ? matchGender !== rosterGender : matchGender !== 'mixed' && categories.some(c=>c !== 'unknown' && c !== matchGender))
  const tier = context.tournament_level ?? null
  const professionalEvent = tier !== null && professionalTiers.has(tier)
  // Promises is junior and Beyond is amateur. Their FIP brand alone does not establish professional level.
  const excludedTier = tier === 'fip_promises' || tier === 'fip_beyond'
  const rankedRoster = completeRoster && roster.every(p=>Number.isInteger(Number(p.ranking)) && Number(p.ranking)>0)
  const resultGender: DatasetGender = conflict ? 'unknown' : matchGender !== 'unknown' ? matchGender : rosterGender
  return {
    version:'match-context-v1', gender:resultGender,
    level:professionalEvent || (!excludedTier && rankedRoster) ? 'professional' : 'unknown',
    genderSource:conflict ? 'conflict' : matchGender !== 'unknown' ? 'match' : rosterGender !== 'unknown' ? 'players' : 'unknown',
    levelSource:professionalEvent ? 'tournament' : !excludedTier && rankedRoster ? 'players' : 'unknown',
    genderReason:conflict ? 'Match category conflicts with linked player records. Review the source.' : matchGender !== 'unknown' ? 'Recorded match category.' : rosterGender !== 'unknown' ? 'Categories from all four linked player records.' : 'No match category and no complete, consistent linked roster.',
    levelReason:professionalEvent ? `Recorded professional competition tier: ${tier}.` : !excludedTier && rankedRoster ? 'All four linked players have a recorded positive FIP ranking.' : excludedTier ? 'Junior or amateur FIP competition; professional level is not assumed.' : 'No recognised professional tier or complete ranked roster.',
    tournamentId:context.tournament_id ?? null,tournamentName:context.tournament_name ?? null,competitionTier:tier,
    playerIds:roster.flatMap(p=>typeof p.id === 'string' ? [p.id] : []),resolvedAt,
  }
}

export function applyDatasetMetadataOverride(derived: DatasetMetadata, input: unknown, by: string, at: string): DatasetMetadata {
  if(input == null) return derived
  if(typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid dataset metadata correction.')
  const b = input as Record<string, unknown>
  if(!datasetGenders.includes(b.gender as DatasetGender) || !datasetLevels.includes(b.level as DatasetLevel)) throw Error('Choose a supported gender category and playing level.')
  if(typeof b.reason !== 'string' || b.reason.trim().length < 3 || b.reason.length > 500) throw Error('Explain the metadata correction in 3–500 characters.')
  return {...derived,gender:b.gender as DatasetGender,level:b.level as DatasetLevel,
    genderSource:b.gender !== derived.gender ? 'operator' : derived.genderSource,
    levelSource:b.level !== derived.level ? 'operator' : derived.levelSource,
    genderReason:b.gender !== derived.gender ? b.reason.trim() : derived.genderReason,
    levelReason:b.level !== derived.level ? b.reason.trim() : derived.levelReason,
    override:{by,at,reason:b.reason.trim(),previousGender:derived.gender,previousLevel:derived.level}}
}
