// @vitest-environment jsdom
import React from 'react'
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {NextIntlClientProvider} from 'next-intl'
import messages from '@/messages/en.json'
import type {PlayLeaderboard} from './types'
vi.stubGlobal('React',React)
const push = vi.hoisted(() => vi.fn())
vi.mock('@/i18n/navigation',()=>({useRouter:()=>({push})}))
const social=vi.hoisted(()=>({ids:[] as string[]}))
vi.mock('./useMemberFollows',()=>({useMemberFollows:()=>({ids:social.ids,ready:true,error:false,busy:false,toggle:vi.fn()})}))
vi.mock('@/components/player/MemberAvatar',()=>({MemberAvatar:()=>null}))
vi.mock('@/components/PlayerAvatar',()=>({PlayerAvatar:()=>null,PlayerFigure:()=>null}))
vi.mock('@/components/play-invite/InviteDrawer',()=>({default:()=> <div role="dialog">Invite friends</div>}))
import LeadersScreen from './LeadersScreen'
afterEach(()=>{cleanup();social.ids=[]})
it('offers invites with only the own row, and Find players opens Global search',()=>{
 const row={userId:'me',displayName:'Myself',isMe:true,rank:1,netWinnings:0,move:null,accuracy:null,streak:null,isSimulation:false,avatarUrl:null}
 const board={rows:[row,{...row,userId:'other',displayName:'Other player',isMe:false,rank:2}],me:row,weekOffset:0} as unknown as PlayLeaderboard
 render(<NextIntlClientProvider locale="en" messages={messages}><LeadersScreen active board={board} status="ready" period="week" onPeriod={()=>{}} onRetry={()=>{}}/></NextIntlClientProvider>)
 fireEvent.click(screen.getByRole('button',{name:'Friends'}))
 expect(screen.getByText(messages.play.leaders.noFollowing)).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:messages.play.invite.inviteFriends}))
 expect(screen.getByRole('dialog')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:messages.play.leaders.findPlayers}))
 expect(screen.getByRole('button',{name:'Global'}).getAttribute('aria-pressed')).toBe('true')
 const input=screen.getByRole('searchbox')
 expect(document.activeElement).toBe(input)
 fireEvent.change(input,{target:{value:'Other'}})
 expect(screen.getByText('Other player')).toBeTruthy()
})

it('shows inactive friends even when the global leaderboard is empty',()=>{
 social.ids=['friend']
 const row={userId:'friend',displayName:'Resting friend',isMe:false,rank:1,netWinnings:0,move:null,accuracy:null,streak:null}
 const board:PlayLeaderboard={rows:[],friendRows:[row],me:null,weekOffset:0}
 render(<NextIntlClientProvider locale="en" messages={messages}><LeadersScreen active board={board} status="ready" period="week" onPeriod={()=>{}} onRetry={()=>{}}/></NextIntlClientProvider>)
 fireEvent.click(screen.getByRole('button',{name:'Friends'}))
 expect(screen.getByText('Resting friend')).toBeTruthy()
 expect(screen.queryByText(messages.play.leaders.noFollowing)).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Global'}))
 expect(screen.queryByText('Resting friend')).toBeNull()
})

it('keeps the profile accessible before ranking and while standings are unavailable', () => {
 const viewer = {userId:'me',displayName:'Myself',isMe:true,rank:1,netWinnings:0} as PlayLeaderboard['rows'][number]
 const board: PlayLeaderboard = {rows:[],friendRows:[viewer],me:null,weekOffset:0}
 const renderBoard = (status:'ready'|'loading'|'error') => <NextIntlClientProvider locale="en" messages={messages}><LeadersScreen active board={status === 'ready' ? board : null} status={status} period="week" onPeriod={()=>{}} onRetry={()=>{}}/></NextIntlClientProvider>
 const view=render(renderBoard('ready'))
 expect(screen.getByText('Myself')).toBeTruthy()
 expect(screen.getByText('Unranked')).toBeTruthy()
 expect(screen.queryByText('#1')).toBeNull()
 for (const status of ['loading','error','ready'] as const) {
  view.rerender(renderBoard(status))
  fireEvent.click(screen.getByRole('button',{name:'My profile'}))
  expect(push).toHaveBeenLastCalledWith('/profile')
 }
})

it('only crowns the confirmed weekly winner, independently of rank or friends ordering', () => {
 const row={userId:'one',displayName:'One',isMe:true,rank:1,netWinnings:100,move:null,accuracy:null,streak:null,isSimulation:false,avatarUrl:null}
 const rows=[row,{...row,userId:'two',displayName:'Two',isMe:false,rank:2}]
 const show = (confirmedWinnerId:string|null, period:'week'|'season', offset:number) =>
  <NextIntlClientProvider locale="en" messages={messages}><LeadersScreen active board={{rows,me:row,confirmedWinnerId,weekOffset:offset}} status="ready" period={period} onPeriod={()=>{}} onRetry={()=>{}}/></NextIntlClientProvider>
 const view=render(show(null,'week',0))
 const crowns=()=>view.container.querySelectorAll('svg[viewBox="0 0 24 18"]')
 expect(crowns()).toHaveLength(0)
 view.rerender(show(null,'week',1))
 expect(crowns()).toHaveLength(0)
 view.rerender(show('two','week',1))
 expect(crowns()).toHaveLength(1)
 expect(crowns()[0].closest('button')?.textContent).toContain('Two')
 fireEvent.click(screen.getByRole('button',{name:'Friends'}))
 expect(crowns()).toHaveLength(0)
 fireEvent.click(screen.getByRole('button',{name:'Global'}))
 view.rerender(show(null,'season',0))
 expect(crowns()).toHaveLength(0)
})
