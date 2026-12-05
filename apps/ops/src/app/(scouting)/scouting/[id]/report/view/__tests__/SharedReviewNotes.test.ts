// @vitest-environment jsdom
import {createElement} from 'react'
import {render,screen,fireEvent,cleanup} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import ReviewNotes from '../ReviewNotes'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('shows saved shared notes and replay actions without editing controls',async()=>{
 const token='abcdefghijklmnopqrstuv',onSeek=vi.fn()
 const fetcher=vi.fn(async(_url:string)=>Response.json({notes:[{id:'note',author_name:'Coach',video_url:'https://example.com/match.mp4',video_seconds:23,tag:'highlight',note:'Review this return.',created_at:'2026-12-01T10:00:00Z'}]}))
 vi.stubGlobal('fetch',fetcher)
 render(createElement(ReviewNotes,{context:{matchId:'match',manual:false,userId:'',shareToken:token},videoUrl:'',clock:null,onSeek,readOnly:true}))
 expect(await screen.findByText('Review this return.')).toBeTruthy()
 expect(screen.queryByRole('textbox')).toBeNull()
 expect(screen.queryByRole('button',{name:'Save review note'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Remove my note'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Play 00:00:23'}))
 expect(onSeek).toHaveBeenCalledWith('https://example.com/match.mp4',23)
 expect(fetcher.mock.calls[0][0]).toBe(`/s/${token}/data/notes`)
})
