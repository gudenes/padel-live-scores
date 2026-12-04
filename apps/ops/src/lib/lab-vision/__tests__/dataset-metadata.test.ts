import {describe,it,expect} from 'vitest'
import {resolveDatasetMetadata,applyDatasetMetadataOverride} from '../dataset-metadata'
const roster=Array.from({length:4},(_,i)=>({id:`player-${i}`,category:'men',ranking:i+1}))
describe('Dataset metadata from linked match data',()=>{
 it('uses recorded Premier/FIP competition and match category',()=>{expect(resolveDatasetMetadata({match_category:'women',tournament_level:'p1'})).toMatchObject({gender:'women',genderSource:'match',level:'professional',levelSource:'tournament'})})
 it('resolves private matches from all four linked players and rankings',()=>{expect(resolveDatasetMetadata({roster})).toMatchObject({gender:'men',genderSource:'players',level:'professional',levelSource:'players'})})
 it('preserves mixed categories without guessing from names',()=>{expect(resolveDatasetMetadata({roster:roster.map((p,i)=>({...p,category:i<2?'women':'men'}))}).gender).toBe('mixed')})
 it('surfaces conflicting category evidence',()=>{expect(resolveDatasetMetadata({match_category:'women',roster})).toMatchObject({gender:'unknown',genderSource:'conflict'})})
 it('does not certify a partial, duplicate or unranked roster',()=>{for(const r of [roster.slice(0,1),[roster[0],roster[0],roster[2],roster[3]],roster.map(p=>({...p,ranking:0}))]) expect(resolveDatasetMetadata({roster:r}).level).toBe('unknown');expect(resolveDatasetMetadata({roster:roster.slice(0,1)}).gender).toBe('unknown')})
 it('does not mark amateur or junior FIP events professional by their brand',()=>{for(const tournament_level of ['fip_promises','fip_beyond'])expect(resolveDatasetMetadata({tournament_level,roster}).level).toBe('unknown')})
 it('never classifies free-text tournament names',()=>{expect(resolveDatasetMetadata({tournament_name:'Premier style club social',tournament_level:null}).level).toBe('unknown')})
 it('records attributed corrections and preserves derived evidence',()=>{const base=resolveDatasetMetadata({roster},'2026-12-04T20:00:00Z');const changed=applyDatasetMetadataOverride(base,{gender:'men',level:'advanced',reason:'Club exhibition'},'operator','now');expect(changed).toMatchObject({genderSource:'players',level:'advanced',levelSource:'operator',override:{previousLevel:'professional',by:'operator'}});expect(base.level).toBe('professional');expect(()=>applyDatasetMetadataOverride(base,{gender:'men',level:'elite',reason:'x'},'operator','now')).toThrow();expect(()=>applyDatasetMetadataOverride(base,{gender:'men',level:'advanced',reason:''},'operator','now')).toThrow()})
})
