import {ProjectError,rounds} from './rules'
import {matchDurationMinutes} from '../match-duration'
export const durationOptions={'':'All durations',short:'Under 60 min',medium:'60–89 min',long:'90–119 min',extended:'120+ min',unknown:'Duration unavailable'} as const
export const sortOptions={newest:'Newest first',oldest:'Oldest first',longest:'Longest first',shortest:'Shortest first'} as const
export type ProjectListFilters={round:string;duration:keyof typeof durationOptions;sort:keyof typeof sortOptions;pageSize:number}
export const defaultListFilters:ProjectListFilters={round:'',duration:'',sort:'newest',pageSize:250}
export function parseListFilters(input:unknown):ProjectListFilters{
 if(input===undefined)return {...defaultListFilters}
 if(!input||typeof input!=='object'||Array.isArray(input))throw new ProjectError('Invalid list filters.')
 const f={...defaultListFilters,...input} as ProjectListFilters
 if(typeof f.round!=='string'||f.round&&!Object.hasOwn(rounds,f.round)||!Object.hasOwn(durationOptions,f.duration)||!Object.hasOwn(sortOptions,f.sort)||![50,100,250].includes(f.pageSize))throw new ProjectError('Choose valid list filters.')
 return {round:f.round,duration:f.duration,sort:f.sort,pageSize:f.pageSize}
}
const roundAliases:Record<string,string[]>={final:['final','finals','f'],semifinal:['semifinal','semifinals','sf','1/2'],quarterfinal:['quarterfinal','quarterfinals','quarter','qf','1/4'],round_of_16:['roundof16','r16','1/8'],round_of_32:['roundof32','r32','1/16'],round_of_64:['roundof64','r64','1/32']}
export function matchesListFilters(row:{round:string|null;duration:unknown},f:ProjectListFilters){
 if(f.round&&!roundAliases[f.round]?.includes((row.round??'').toLowerCase().replace(/[ _-]/g,'')))return false
 const minutes=matchDurationMinutes(row.duration)
 if(!f.duration)return true
 if(f.duration==='unknown')return minutes===null
 if(minutes===null)return false
 return f.duration==='short'?minutes<60:f.duration==='medium'?minutes>=60&&minutes<90:f.duration==='long'?minutes>=90&&minutes<120:minutes>=120
}
