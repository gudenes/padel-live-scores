import {describe,it,expect} from 'vitest'
import {parseDirectorySort,compareValues,directorySortValue,validDirectorySort} from '../directory-sort'
import {readSavedView,savedViewChanges} from '../saved-player-views'
import type {Person,Summary} from '../model'
describe('directory sorting',()=>{
 it('preserves legacy defaults and supports reverse direction',()=>{
 expect(parseDirectorySort('rank')).toEqual({key:'rank',direction:'asc'})
 expect(parseDirectorySort('impact')).toEqual({key:'impact',direction:'desc'})
 expect(parseDirectorySort('rank:desc')).toEqual({key:'rank',direction:'desc'})
 expect(validDirectorySort('constructor')).toBe(false)
 expect(validDirectorySort('rank:bad')).toBe(false)
 })
 it.each(['asc','desc'])('keeps missing values last when %s',direction=>{
 expect([null,3,1,2].sort((a,b)=>compareValues(a,b,direction))).toEqual(direction==='asc'?[1,2,3,null]:[3,2,1,null])
 })
 it('sorts rates by denominator and preserves recorded zero',()=>{
 const s={points:100,winners:0,matches:2,impact:6,wins:1,losses:1,smashes:0} as Summary
 expect(directorySortValue('winners',[],s,0,[])).toBe(0)
 expect(directorySortValue('smash',[],s,0,[])).toBeNull()
 expect(directorySortValue('record',[],s,0,[])).toBe(.5)
 expect(directorySortValue('rank',[{ranking:null}] as Person[],s,0,[])).toBeNull()
 })
 it('restores gender season and descending column sorting in saved views',()=>{
 const view=readSavedView({id:'test',name:'Catalunya women',match:'all',rules:[],search:{gender:'women',year:'2026',sort:'rank:desc'}})
 expect(savedViewChanges(view)).toMatchObject({gender:'women',year:'2026',sort:'rank:desc',page:null})
 })
})

it('sorts by pair win rate at full precision in the selected rally band', () => {
  const guide = {
    complete: 20, completeW: 10, b0: 2, b0W: 0, b1: 3, b1W: 2, b2: 5, b2W: 3,
    b3: 4, b3W: 1, b4: 6, b4W: 4, b1Own: 8, b1Direct: 1,
  }
  const value = (sort: string, facts: Record<string, number> = guide) =>
    directorySortValue(parseDirectorySort(sort).key, [], { guide: facts } as unknown as Summary, 0, [])
  expect(value('rallyWinAll')).toBe(50)
  expect(value('rallyWin0to4')).toBe(0)
  expect(value('rallyWin5to9')).toBeCloseTo(200 / 3, 8)
  expect(value('rallyWin10to14')).toBe(60)
  expect(value('rallyWin15to19')).toBe(25)
  expect(value('rallyWin20plus')).toBeCloseTo(200 / 3, 8)
  expect(value('rallyWin5to9', {complete: 2, b0: 2})).toBeNull()
  expect(value('rallyWinAll', {})).toBeNull()
  expect(value('rallyWin20plus', {...guide, complete: 21})).toBeNull()
  expect(validDirectorySort('rallyWinAll:asc')).toBe(true)
  expect(validDirectorySort('rallyWin6to8:desc')).toBe(false)
  const view = readSavedView({ id:'v', name:'Long rallies', match:'all',rules:[],
    search:{year:'2026',circuit:'premier',tiers:'finals',sort:'rallyWin20plus:desc'} })
  expect(savedViewChanges(view)).toMatchObject({sort:'rallyWin20plus:desc',circuit:'premier',tiers:'finals',page:null})
})
