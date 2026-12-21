import {describe,expect,it} from 'vitest'
import {linkedPlayers,sameRoster} from '../tracking-roster'

const roster=['a','b','c','d'].map(id=>({id,name:'Player '+id}))
const tracks=roster.map((p,i)=>({...p,team:Math.floor(i/2),key:'p'+(3-i)}))

describe('tracking links',()=>{
 it('counts roster IDs, independent of track keys and camera order',()=>{
  expect(linkedPlayers(roster,tracks.slice().reverse())).toBe(4)
  expect(linkedPlayers(roster,tracks.map(p=>({...p,team:1-p.team})))).toBe(0)
 })
 it('distinguishes anonymous tracks from exact legacy names',()=>{
  const legacy=tracks.map(p=>({...p,id:null}))
  expect(linkedPlayers(roster,legacy)).toBe(4)
  expect(linkedPlayers(roster,legacy.map((p,i)=>({...p,name:['Far left','Far right','Near left','Near right'][i]})))).toBe(0)
  expect(linkedPlayers(roster,[legacy[0],...legacy])).toBe(3)
 })
 it('requires four real IDs even when the submitted and stored lists agree',()=>{
  for(const ids of [undefined,[],['a','b','c',null],['a','b','c','unknown-3'],['a','b','c','c']])
   expect(sameRoster(ids,ids)).toBe(false)
 })
})
