import {beforeEach, expect, it, vi} from 'vitest'
import type {HistoryMatch} from '../data'
import {reviewedSeasonRow, seasonCredits} from '../reviewed-season'
const load = vi.hoisted(() => vi.fn())
vi.mock('../../provisional-report', () => ({provisionalReport: load}))

const [seasonCredit, r16] = seasonCredits
const match = {id:seasonCredit.match, manual:false, date:'2026-02-10', status:'finished',
  tournament:'Riyadh', round:'R32', playerIds:['a','b','c','d']} as HistoryMatch
const opening = {servePlacement:'wide', bounceX:4, bounceY:1, returnDirection:'parallel'}
const session = { players:match.playerIds.map(id=>({id})), revision:2,
  document:{rallies:[{point:{outcome:'winner',opening}}, {undone:true,point:{opening}},
    {point:{outcome:'forced',opening}}]} }
const release = {declinedAssists:new Map([[1,1]]),digest:seasonCredit.digest,initialReport:{session},
  details:{gaps:[2],evidence:{coverage:{total:2}}}}
beforeEach(()=>{load.mockReset().mockResolvedValue(release)})

it('projects only the pinned release and leaves the frozen document untouched', async()=>{
  const row=await reviewedSeasonRow(match.id,[match],[])
  expect(row).toMatchObject({match_id:match.id,manual:false,source:'video',date:match.date,
    document:{rallies:[{point:{outcome:'winner',opening}}, {undone:true},
      {point:{outcome:'forced',opening:{returnDirection:'parallel'}}}]}})
  expect((row?.document as typeof session.document).rallies[2].point.opening).toEqual({returnDirection:'parallel'})
  expect(session.document.rallies[2].point.opening.servePlacement).toBe('wide')
  expect(row?.declinedAssists?.get(1)).toBe(1)
  expect(load).toHaveBeenCalledOnce()
})
it('never adds a duplicate or reads unrelated research', async()=>{
  expect(await reviewedSeasonRow(match.id,[match],[{manual:false,match_id:match.id}])).toBeNull()
  expect(await reviewedSeasonRow(match.id,[{...match,id:'other'}],[])).toBeNull()
  expect(await reviewedSeasonRow(match.id,[{...match,status:'live'}],[])).toBeNull()
  expect(load).not.toHaveBeenCalled()
})
it('does not credit a changed roster, different release, missing report or incomplete ledger', async()=>{
  expect(await reviewedSeasonRow(match.id,[{...match,playerIds:['a','c','b','d']}],[])).toBeNull()
  load.mockResolvedValueOnce({...release,digest:'different'}).mockResolvedValueOnce(null)
    .mockResolvedValueOnce({...release,details:{gaps:[],evidence:{coverage:{total:3}}}})
  for(let i=0;i<3;i++) expect(await reviewedSeasonRow(match.id,[match],[])).toBeNull()
})

it('keeps both Riyadh rounds separate and rejects crossed digests or duplicate credit', async()=>{
  const history = [match,{...match,id:r16.match,round:'R16'}]
  expect(await reviewedSeasonRow('unlisted', history, [])).toBeNull()
  expect(load).not.toHaveBeenCalled()
  expect(await reviewedSeasonRow(r16.match,history,[])).toBeNull()
  load.mockResolvedValueOnce({...release,digest:r16.digest})
  const row=await reviewedSeasonRow(r16.match,history,[{manual:false,match_id:match.id}])
  expect(row?.match_id).toBe(r16.match)
  expect(await reviewedSeasonRow(r16.match,history,[row!])).toBeNull()
  expect((await reviewedSeasonRow(match.id,history,[row!]))?.match_id).toBe(match.id)
})
