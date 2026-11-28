// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,cleanup} from '@testing-library/react'
import {it,expect,vi,afterEach} from 'vitest'
vi.mock('next/link',()=>({useLinkStatus:()=>({pending:false}),default:({children,prefetch,...props}:Record<string,unknown>)=>createElement('a',props,children as never)}))
import CompactMatchCard from '../../CompactMatchCard'
import type {MatchCardRow} from '../../MatchCard'
const row:MatchCardRow={kind:'match',match_id:'match',has_scouting:false,source:'video',document:null,revision:0,updated_at:'',tournament_name:'Major',match_status:'finished',duration:'1:32',official_sets:[{a:6,b:4},{a:7,b:5}],players:[{id:'a',name:'Tapia'},{id:'b',name:'Coello'},{id:'c',name:'Opponent A'},{id:'d',name:'Opponent B'}]}
afterEach(cleanup)
it('reuses official scores and scouting actions in list and card layouts, retaining the project return link',()=>{
 const view=render(createElement(CompactMatchCard,{row,layout:'list',scoutingSummary:null,user:{isScouter:true},returnTo:'/scouting/projects?project=pair'}))
 expect(screen.getByLabelText('Set 1: 6').textContent).toBe('6')
 expect(screen.getByLabelText('Set 2: 5').textContent).toBe('5')
 expect(screen.getByText('Duration · 1h 32m')).toBeTruthy()
 const href=new URL(screen.getByRole('link',{name:'Scout'}).getAttribute('href')!,'https://local.test')
 expect(href.searchParams.get('tab')).toBe('live');expect(href.searchParams.get('returnTo')).toBe('/scouting/projects?project=pair')
 view.rerender(createElement(CompactMatchCard,{row,user:{isViewer:true}}))
 expect(screen.queryByRole('link',{name:'Scout'})).toBeNull()
 expect(screen.queryByText('Duration · 1h 32m')).toBeNull()
 expect(screen.getByLabelText('Set 1: 6')).toBeTruthy()
})
it('uses saved scouting scores when official scores are unavailable without replaying absent documents',()=>{
 render(createElement(CompactMatchCard,{row:{...row,has_scouting:true,official_sets:[]},layout:'list',scoutingSummary:{completed:true,failed:false,sets:[{a:6,b:2},{a:6,b:3}]}}))
 expect(screen.getByText('Scouted')).toBeTruthy();expect(screen.getByLabelText('Set 2: 3')).toBeTruthy()
})
