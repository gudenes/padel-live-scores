// @vitest-environment jsdom
import React from 'react'
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {NextIntlClientProvider} from 'next-intl'
import messages from '@/messages/en.json'
import type {PlayLeaderboard} from './types'
vi.stubGlobal('React',React)
vi.mock('@/i18n/navigation',()=>({useRouter:()=>({push:vi.fn()})}))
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

it.each([[1, 2, 1], [2, 3, 0]])('crowns rank one only (visible ranks %i and %i)', (first, second, crowns) => {
 const row={userId:'one',displayName:'One',isMe:false,rank:first,netWinnings:100,move:null,accuracy:null,streak:null,isSimulation:false,avatarUrl:null}
 const board={rows:[row,{...row,userId:'two',displayName:'Two',rank:second}],me:null,weekOffset:0} as PlayLeaderboard
 const view=render(<NextIntlClientProvider locale="en" messages={messages}><LeadersScreen active board={board} status="ready" period="week" onPeriod={()=>{}} onRetry={()=>{}}/></NextIntlClientProvider>)
 expect(view.container.querySelectorAll('svg[viewBox="0 0 24 18"]').length).toBe(crowns)
 if(crowns)expect(view.container.querySelector('[data-podium="1"] svg[viewBox="0 0 24 18"]')).toBeTruthy()
})
