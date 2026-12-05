import React from 'react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'

const mocks=vi.hoisted(()=>({query:vi.fn(),cookie:vi.fn(),kind:vi.fn()}))
vi.mock('@/lib/db',()=>({pgPool:()=>({query:mocks.query})}))
vi.mock('next/headers',()=>({cookies:async()=>({get:mocks.cookie})}))
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('not found')}}))
vi.mock('@/lib/scouting/shared-report-access',()=>({resolveShareMatchKind:mocks.kind}))
vi.mock('../EmailGate',()=>({default:()=>null}))
vi.mock('../SharedReport',()=>({default:()=>null}))
import Page from '../page'
import EmailGate from '../EmailGate'
import SharedReport from '../SharedReport'
import {shareTokenHash} from '@/lib/scouting/share-token'
import {visitorCookie} from '@/lib/scouting/share-verification'

const token='a'.repeat(22),session='b'.repeat(43),matchId='11111111-1111-4111-8111-111111111111'
const ctx={params:Promise.resolve({token})},snapshot={videoUrl:null,updatedAt:'2026-12-05'}
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('React',React)})
afterEach(()=>vi.unstubAllGlobals())

it('keeps unverified visitors at the email gate without reading match resources',async()=>{
 mocks.query.mockResolvedValueOnce({rows:[{token_hash:shareTokenHash(token)}]})
 mocks.cookie.mockReturnValue(undefined)
 expect((await Page(ctx)).type).toBe(EmailGate)
 expect(mocks.cookie).toHaveBeenCalledWith(visitorCookie(shareTokenHash(token)))
 expect(mocks.query).toHaveBeenCalledTimes(1)
 expect(mocks.kind).not.toHaveBeenCalled()
})

it('does not disclose a report when its visitor session is expired',async()=>{
 mocks.query.mockResolvedValueOnce({rows:[{}]}).mockResolvedValueOnce({rows:[]})
 mocks.cookie.mockReturnValue({value:session})
 expect((await Page(ctx)).type).toBe(EmailGate)
 expect(mocks.query.mock.calls[1][1]).toEqual([shareTokenHash(session),shareTokenHash(token)])
 expect(mocks.kind).not.toHaveBeenCalled()
})

it.each(['manual','canonical'] as const)('connects verified existing links to their %s match resources',async kind=>{
 mocks.cookie.mockReturnValue({value:session})
 mocks.query.mockResolvedValueOnce({rows:[{}]}).mockResolvedValueOnce({rows:[{email:'viewer@example.test'}]})
  .mockResolvedValueOnce({rows:[{match_id:matchId,snapshot}]}).mockResolvedValueOnce({rows:[]})
 mocks.kind.mockResolvedValue(kind)
 const result=await Page(ctx)
 expect(result.type).toBe(SharedReport)
 expect(result.props.data).toBe(snapshot)
 expect(result.props.reviewContext).toEqual({matchId,manual:kind==='manual',userId:'',shareToken:token})
})

it('preserves the saved report if its legacy match namespace cannot be resolved',async()=>{
 mocks.cookie.mockReturnValue({value:session})
 mocks.query.mockResolvedValueOnce({rows:[{}]}).mockResolvedValueOnce({rows:[{email:'viewer@example.test'}]})
  .mockResolvedValueOnce({rows:[{match_id:matchId,snapshot}]}).mockResolvedValueOnce({rows:[]})
 mocks.kind.mockResolvedValue(null)
 const result=await Page(ctx)
 expect(result.type).toBe(SharedReport)
 expect(result.props.data).toBe(snapshot)
 expect(result.props.reviewContext).toBeUndefined()
})

it('loads replay alignment only for the resolved match namespace and connected source',async()=>{
 const data={...snapshot,videoUrl:'https://example.test/match.mp4'}
 mocks.cookie.mockReturnValue({value:session})
 mocks.query.mockResolvedValueOnce({rows:[{}]}).mockResolvedValueOnce({rows:[{email:'viewer@example.test'}]})
  .mockResolvedValueOnce({rows:[{match_id:matchId,snapshot:data}]}).mockResolvedValueOnce({rows:[]})
  .mockResolvedValueOnce({rows:[{recorded_seconds:10,replay_seconds:30}]})
 mocks.kind.mockResolvedValue('manual')
 const result=await Page(ctx)
 expect(mocks.query.mock.calls[4][0]).toContain('match_kind=$2')
 expect(mocks.query.mock.calls[4][1]).toEqual([matchId,'manual',data.videoUrl])
 expect(result.props.data.replayAlignment).toEqual({recorded_seconds:10,replay_seconds:30})
})
