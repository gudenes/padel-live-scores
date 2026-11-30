import {it,expect,vi} from 'vitest'
vi.mock('server-only',()=>({}))
const state=vi.hoisted(()=>({files:new Map<string,string>(),derive:vi.fn(()=>({p:[]}))}))
const remote=vi.hoisted(()=>({objects:new Map<string,string>(),send:vi.fn()}))
vi.mock('@/lib/match-video-storage',()=>({videoStorage:()=>({Bucket:'private-test',client:{send:remote.send}})}))
vi.mock('node:fs/promises',()=>({mkdir:vi.fn(),readFile:vi.fn(async(p:string)=>{if(!state.files.has(p))throw Object.assign(Error(),{code:'ENOENT'});return state.files.get(p)}),writeFile:vi.fn(async(p:string,v:string)=>{state.files.set(p,v)}),rename:vi.fn(async(a:string,b:string)=>{state.files.set(b,state.files.get(a)!);state.files.delete(a)})}))
vi.mock('../../movement-series',()=>({movementSeries:state.derive}))
vi.mock('../../movement-efforts',()=>({motionSeries:()=>({p:[]})}))
import {materializedMovement} from '../materialized-movement'
it('reuses durable production artifacts after the module restarts',async()=>{
 vi.stubEnv('NODE_ENV','production')
 remote.send.mockImplementation(async(command:any)=>{
  const {Key,Body}=command.input
  if(Body){remote.objects.set(Key,Body);return {}}
  const value=remote.objects.get(Key)
  if(!value)throw Object.assign(Error('Missing'),{name:'NoSuchKey'})
  return {ContentLength:value.length,Body:{transformToString:async()=>value}}
 })
 const viewer={prefix:'production/',manifest:{start:0,end:60,players:[{key:'p'}],movement:{version:1}}}
 const read=vi.fn(async()=>({version:1,data:{p:[]},motion:{p:[]}})),job={id:'production',updated_at:'revision-1'}
 try{
  expect((await materializedMovement(job,viewer,read)).pending).toBe(true)
  await vi.waitFor(()=>expect(remote.objects.size).toBe(1))
  vi.resetModules()
  const restarted=await import('../materialized-movement')
  expect((await restarted.materializedMovement(job,viewer,read)).data).toEqual({p:[]})
  expect(read).toHaveBeenCalledTimes(1)
 }finally{vi.unstubAllEnvs()}
})
const savedCount=()=>[...state.files.keys()].filter(p=>/hub-movement\/[a-f0-9]{64}\.json$/.test(p)).length
it('persists a completed derivation and only rebuilds for a new revision',async()=>{
 vi.stubEnv('NODE_ENV','development')
 const viewer={prefix:'test/',manifest:{start:0,end:60,players:[{key:'p'}]}},read=vi.fn(async()=>({rows:[]}))
 const job={id:'test',updated_at:'revision-1'}
 expect((await materializedMovement(job,viewer,read)).pending).toBe(true)
 await vi.waitFor(()=>expect(savedCount()).toBe(1))
 expect((await materializedMovement(job,viewer,read)).data).toEqual({p:[]})
 expect(read).toHaveBeenCalledTimes(1)
 expect(state.derive).toHaveBeenCalledTimes(1)
 await materializedMovement({...job,updated_at:'revision-2'},viewer,read)
 await vi.waitFor(()=>expect(savedCount()).toBe(2))
 expect(read).toHaveBeenCalledTimes(2)
 vi.unstubAllEnvs()
})
it('reuses published movement instead of deriving raw tracking again',async()=>{
 vi.stubEnv('NODE_ENV','development')
 state.derive.mockClear()
 const viewer={prefix:'published/',manifest:{start:0,end:60,players:[{key:'p'}],movement:{version:1}}}
 const read=vi.fn(async()=>({version:1,data:{p:[]},motion:{p:[]}}))
 const before=savedCount(),job={id:'published',updated_at:'revision-1'}
 await materializedMovement(job,viewer,read)
 await vi.waitFor(()=>expect(savedCount()).toBe(before+1))
 expect(read).toHaveBeenCalledWith('movement-000.json')
 expect(state.derive).not.toHaveBeenCalled()
 expect((await materializedMovement(job,viewer,read)).data).toEqual({p:[]})
 vi.unstubAllEnvs()
})
it('allows retry after a failed storage read without restarting the service',async()=>{
 vi.stubEnv('NODE_ENV','development')
 const viewer={prefix:'retry/',manifest:{start:0,end:60,players:[{key:'p'}],movement:{version:1}}}
 const read=vi.fn().mockRejectedValueOnce(new Error('Storage timeout')).mockResolvedValue({version:1,data:{p:[]},motion:{p:[]}})
 const job={id:'retry',updated_at:'revision-1'},before=savedCount()
 await materializedMovement(job,viewer,read)
 await vi.waitFor(async()=>expect((await materializedMovement(job,viewer,read)).unavailable).toBe(true))
 const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+6000)
 try{
  expect((await materializedMovement(job,viewer,read)).pending).toBe(true)
  await vi.waitFor(()=>expect(savedCount()).toBe(before+1))
  expect((await materializedMovement(job,viewer,read)).data).toEqual({p:[]})
  expect(read).toHaveBeenCalledTimes(2)
 }finally{clock.mockRestore();vi.unstubAllEnvs()}
})
it('resumes completed chunks after an interrupted download',async()=>{
 vi.stubEnv('NODE_ENV','development')
 const viewer={prefix:'resume/',manifest:{start:0,end:420,players:[{key:'p'}],movement:{version:1}}}
 const good={version:1,data:{p:[]},motion:{p:[]}},job={id:'resume',updated_at:'revision-1'},before=savedCount()
 const read=vi.fn(async(name:string)=>{if(name==='movement-006.json')throw Error('Interrupted');return good})
 await materializedMovement(job,viewer,read)
 await vi.waitFor(async()=>expect((await materializedMovement(job,viewer,read)).unavailable).toBe(true))
 const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+6000)
 try{
  read.mockImplementation(async()=>good)
  await materializedMovement(job,viewer,read)
  await vi.waitFor(()=>expect(savedCount()).toBe(before+1))
  expect(read.mock.calls.filter(([name])=>name==='movement-000.json')).toHaveLength(1)
  expect(read.mock.calls.filter(([name])=>name==='movement-006.json')).toHaveLength(2)
 }finally{clock.mockRestore();vi.unstubAllEnvs()}
})
