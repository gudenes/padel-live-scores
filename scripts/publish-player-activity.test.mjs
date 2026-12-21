import test from 'node:test'
import assert from 'node:assert/strict'
import {validate,publish} from './publish-player-activity.mjs'

function sample(){
  return {
    season:2026, through_date:'2026-12-06',
    expected:{profiles:1,editions:1,starts:1,men22:0,women22:0},
    editions:[{edition_id:1,starts_on:'2026-12-01',tour:'FIP Tour'}],
    profiles:[{profile_id:1,verified_fip_id:'P212772'}],player_links:[],
    decisions:[{profile_id:1,edition_id:1,basis:'scored_match'}],reviews:[],
  }
}

test('one credit per edition, independent of rounds',()=>{
  const data=sample()
  validate(data)
  data.decisions.push({...data.decisions[0],basis:'fip_result'})
  assert.throws(()=>validate(data),/Duplicate key/)
})
test('an entry or a walkover cannot create a start',()=>{
  const data=sample()
  data.decisions[0].basis='entry'
  assert.throws(()=>validate(data),/Unsupported/)
  data.decisions[0].basis='walkover_only'
  assert.throws(()=>validate(data))
})
test('reject later editions and unofficial links',()=>{
  const data=sample()
  data.editions[0].starts_on='2026-12-10'
  assert.throws(()=>validate(data))
  data.editions[0].starts_on='2026-12-01'
  data.decisions[0].source_url='https://www.padelfip.com.example.org/'
  assert.throws(()=>validate(data))
})
test('a scored match needs four distinct identities',()=>{
  const data=sample()
  data.reviews.push({decision:'played',expected_ids:['a','b','b','d'],source_url:'https://www.padelfip.com/'})
  assert.throws(()=>validate(data),/Duplicate player/)
  data.reviews[0].expected_ids[2]=null
  assert.throws(()=>validate(data))
})
test('a stale release cannot overwrite a more recent review',async()=>{
  const client={query:async sql=>{
    assert(!sql.includes('DELETE'))
    return {rows:[{revision:'later',cutoff:'2026-12-06'}]}
  }}
  await assert.rejects(publish(client,sample()),/current revision/)
})
