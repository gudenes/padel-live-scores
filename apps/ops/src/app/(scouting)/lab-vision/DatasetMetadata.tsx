'use client'
import {datasetGenders,datasetLevels,type DatasetMetadata} from '@/lib/lab-vision/dataset-metadata'
import type {Sample} from '@/lib/lab-vision/training'
export type MetadataOverride={gender:string;level:string;reason:string}
export default function DatasetMetadataPanel({annotations,overrides,onChange}:{annotations:Sample[];overrides:Record<string,MetadataOverride>;onChange:(value:Record<string,MetadataOverride>)=>void}){
 const matches=[...new Map(annotations.map(a=>[a.matchId,a])).values()]
 const change=(id:string,derived:DatasetMetadata,key:keyof MetadataOverride,value:string)=>onChange({...overrides,[id]:{...(overrides[id]??{gender:derived.gender,level:derived.level,reason:''}),[key]:value}})
 return <section className="lv-card lvt-section"><h3>Level and gender from the match</h3><p>Prefilled from recorded match category, competition tier and linked players. These values and their sources are frozen into new datasets.</p>
  <div className="lvt-scroll"><table className="lvt-table"><thead><tr><th>Match</th><th>Gender category</th><th>Playing level</th><th>Source / correction</th></tr></thead><tbody>{matches.map(a=>{
   const m=a.datasetMetadata as DatasetMetadata|undefined;if(!m)return <tr key={a.matchId}><td>{a.fileName}</td><td colSpan={3}>Metadata unavailable. Refresh to load match records.</td></tr>
   const override=overrides[a.matchId]
   return <tr key={a.matchId}><th scope="row">{a.fileName}<small className="lvt-block">{m.tournamentName??'Private or unlinked match'}{m.competitionTier?` · ${m.competitionTier}`:''}</small></th><td>{override?.gender??m.gender}<small className="lvt-block">{override&&override.gender!==m.gender?'Operator correction':m.genderSource}</small></td><td>{override?.level??m.level}<small className="lvt-block">{override&&override.level!==m.level?'Operator correction':m.levelSource}</small></td><td><p>{m.genderReason}</p><p>{m.levelReason}</p><details><summary>Correct for the next snapshot</summary><div className="lvt-form"><label>Gender category for {a.fileName}<select value={override?.gender??m.gender} onChange={e=>change(a.matchId,m,'gender',e.target.value)}>{datasetGenders.map(v=><option key={v}>{v}</option>)}</select></label><label>Playing level for {a.fileName}<select value={override?.level??m.level} onChange={e=>change(a.matchId,m,'level',e.target.value)}>{datasetLevels.map(v=><option key={v}>{v}</option>)}</select></label><label>Reason for correction<input maxLength={500} value={override?.reason??''} onChange={e=>change(a.matchId,m,'reason',e.target.value)} placeholder="Why the recorded data needs a correction"/></label>{override&&<button className="ui-btn" onClick={()=>{const next={...overrides};delete next[a.matchId];onChange(next)}}>Use linked match data</button>}</div></details></td></tr>
  })}</tbody></table></div>
  <p className="lvt-footnote">Unknown and conflicting records stay visible. FIP Promises and FIP Beyond do not automatically imply professional level. Corrections affect new snapshots only and retain the original evidence.</p>
 </section>
}
