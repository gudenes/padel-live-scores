import { generateKeyPairSync, sign } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { GET, POST } from '@/app/api/internal/office/route'
import { scouterRouteAllowed } from '@/lib/scouting-permissions'

const auth = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth', () => ({ auth }))
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); auth.mockReset() })

it('blocks anonymous and scoped users on the office feed and scoped users on the page', async () => {
  auth.mockResolvedValueOnce(null)
  expect((await GET()).status).toBe(401)
  for (const role of ['isViewer', 'isScouter']) {
    auth.mockResolvedValueOnce({user:{[role]:true}})
    expect((await GET()).status).toBe(403)
    for (const path of ['/office','/api/internal/office']) {
      expect(scouterRouteAllowed(path,'GET',role==='isViewer')).toBe(false)
    }
  }
  auth.mockResolvedValueOnce({accessUnavailable:true,user:{isOperator:true}})
  expect((await GET()).status).toBe(503)
})

it('only accepts fresh signed summaries, with no arbitrary fields, and rechecks access', async () => {
  vi.useFakeTimers()
  const {publicKey, privateKey} = generateKeyPairSync('ed25519')
  const desk = {name:'Nico',previous:'',match:'Buenos Aires',stage:'Tracking',active:true,attention:false,
    progress:'90%',percent:90,unit:'recording processed',changed:null,seconds:90,duration:100,
    model:'',effort:'',points:null,shots:null}
  const stage = {name:'Preparation',role:'Source',done:1,waiting:0,blocked:0,active:0,elapsed:0,wait:0,owners:[]}
  const frame = {pipeline:{stages:Array(6).fill(stage),matches:[]},sent:Date.now(),checkpoint:Date.now(),agents:2,desks:Array(6).fill(desk),
    totals:{total:95,charted:46,vision:64,published:26}}
  function send(input: unknown, tamper=false) {
    const body = JSON.stringify(input)
    return POST(new Request('https://admin.padellabs.tech/api/internal/office',{method:'POST',body,headers:{
      'content-type':'application/json','content-length':String(Buffer.byteLength(body)),
      'x-office-signature':sign(null, Buffer.from(tamper?'changed':body),privateKey).toString('base64url'),
    }}))
  }
  vi.stubEnv('OFFICE_PUBLISHER_SPKI','')
  expect((await send(frame)).status).toBe(401)
  vi.stubEnv('OFFICE_PUBLISHER_SPKI',publicKey.export({format:'der',type:'spki'}).toString('base64'))
  expect((await send(frame,true)).status).toBe(401)
  expect((await send({...frame,notes:[]})).status).toBe(400)
  expect((await send({...frame,sent:Date.now()-62000})).status).toBe(409)
  expect((await send(frame)).status).toBe(204)
  expect((await send(frame)).status).toBe(409)
  auth.mockResolvedValue({user:{isOperator:true}})
  const read = await GET()
  expect(read.headers.get('cache-control')).toContain('no-store')
  expect(await read.json()).toEqual(frame)
  auth.mockResolvedValueOnce({user:{isViewer:true}})
  expect((await GET()).status).toBe(403)
  vi.advanceTimersByTime(3_601_000)
  expect(await (await GET()).json()).toBe(null)
})
