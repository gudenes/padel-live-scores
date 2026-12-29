import {beforeEach, expect, it, vi} from 'vitest'
import {generateKeyPairSync,sign} from 'node:crypto'
import {activeApproval,decodeApproval,commitApproval,officeMatchIds} from '../office-publication'
import {POST} from '@/app/api/internal/office/release/route'
const f=vi.hoisted(()=>({send:vi.fn(),check:vi.fn()}))
vi.mock('@/lib/match-video-storage',()=>({videoStorage:()=>({client:{send:f.send},Bucket:'test'})}))
vi.mock('../office-check',()=>({officeCheck:f.check}))

beforeEach(()=>{f.send.mockReset();f.check.mockReset()})
it('refuses missing, unsigned and unrelated signatures before reading storage',async()=>{
 const message=JSON.stringify({scope:'admin.padellabs.tech/ultra-1.4/regular-and-season'})
 const signature=sign(null,Buffer.from(message),generateKeyPairSync('ed25519').privateKey).toString('base64url')
 for(const raw of ['{}',JSON.stringify({message,signature}),'null','x'.repeat(65000)]){
   expect(decodeApproval(raw)).toBeNull()
   const r=await POST(new Request('https://localhost/',{method:'POST',body:raw,headers:{'x-office-mode':'commit','content-type':'application/json','content-length':String(raw.length)}}))
   expect(r.status).toBe(403)
 }
 expect(f.send).not.toHaveBeenCalled()
 expect(f.check).not.toHaveBeenCalled()
})
it('an unrelated filename cannot authorize season credit',async()=>{
 const id='00000000-0000-4000-8000-000000000001'
 const prefix='scouting-research/1.4/office-approved/v1/'
 f.send.mockResolvedValueOnce({Contents:[{Key:prefix+'extra.json'},{Key:prefix+id+'.json'},
 {Key:prefix+'15cb140c-58a4-4285-b8a4-cbc1f7318734.json'}]})
 expect(await officeMatchIds()).toEqual([id])
 f.send.mockResolvedValueOnce({Body:{transformToString:async()=>'{}'},ContentLength:2})
 await expect(activeApproval(id)).rejects.toThrow()
})
it('uses create-only storage and never replaces an existing record',async()=>{
 const id='00000000-0000-4000-8000-000000000001'
 f.send.mockRejectedValueOnce({$metadata:{httpStatusCode:412}}).mockRejectedValueOnce({name:'NoSuchKey'})
 await expect(commitApproval('{}',{release:{match:id}} as Parameters<typeof commitApproval>[1])).rejects.toThrow()
 expect(f.send.mock.calls[0][0].input.IfNoneMatch).toBe('*')
 expect(f.send).toHaveBeenCalledTimes(2)
})
