import {it,expect} from 'vitest'
import {contactLog} from '../contact-log'
import type {TimelinePoint} from '../tracking'

const point={id:'p',player:1,outcome:'winner',shot:'half_volley',side:'backhand',previousPlayer:2,previousShot:'block'} as TimelinePoint
it('joins the final pair of taps once, preserves unknown sides and keeps zero speeds',()=>{
 const touches=[3,0,2,1].map((player,i)=>({player,order:[2,3,0,1],snapshot:{time:i+1}}))
 const result=contactLog([point],[{id:'p',touches,observations:{version:1,serve:{player:0,side:'forehand'},taps:[{index:0,player:3,shot:'return',returnType:'lob'},{index:1,player:0,shot:'lob',side:'backhand'}],previousSide:'forehand',movement:[[1,[1,2,0],null,null,null]]}}])
 expect(result.log[0].contacts.map(t=>t.shot)).toEqual(['serve','return','lob','block','half_volley'])
 expect(result.players[0]).toMatchObject({contacts:2,forehand:1,backhand:1,meanKmh:0})
 expect(result.players[1].backhand).toBe(1)
 expect(result.players[2].forehand).toBe(1)
 expect(result.players[3]).toMatchObject({unknown:1,meanKmh:null})
 expect(contactLog([], [{id:'p',touches}]).log).toEqual([])
})
it('counts recorded actions in Pro without adding a guessed serve or shifting a missing tap',()=>{
 expect(contactLog([point],[]).log[0].contacts.map(t=>t.player)).toEqual([2,1])
 const r=contactLog([point],[{id:'p',touches:[{player:3,order:[3,2,0,1]}]}])
 expect(r.log[0].contacts.map(t=>t.player)).toEqual([3,2,1])
 expect(r.players[3].unknown).toBe(1)
})
it('merges a recorded serve into a point ending on the return',()=>{
 const p={...point,player:2,shot:'return',previousPlayer:0,previousShot:'serve'} as TimelinePoint
 const r=contactLog([p],[{id:'p',observations:{version:1,serve:{player:0,side:'forehand'}}}])
 expect(r.log[0].contacts.map(t=>t.shot)).toEqual(['serve','return'])
 expect(r.players[0].forehand).toBe(1)
})
