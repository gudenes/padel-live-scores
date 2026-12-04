'use client'
import {useMemo,useState} from 'react'
import {shotDefinitions,taxonomyVersion} from '@/lib/lab-vision/shot-taxonomy'
import {broadClasses,trainingClass,type Sample} from '@/lib/lab-vision/training'

export default function ShotClasses({annotations,onCreateCollection,busy}:{annotations:Sample[];onCreateCollection:()=>void;busy:boolean}){
 const [query,setQuery]=useState('')
 const definitions=useMemo(()=>shotDefinitions.filter(d=>`${d.name} ${d.family} ${d.definition}`.toLowerCase().includes(query.toLowerCase())),[query])
 return <>
  <section className="lv-card lvt-section"><div className="lvt-title"><div><h3>Make each class mean something clear.</h3><p>Keep the original shot label, its family and the evidence needed to distinguish it.</p></div><span className="lv-badge">Review rubric · v1</span></div>
   <p>The current classifier learns eight broad classes. AI review uses the detailed labels below, including Chiquita and Block. Bandeja, Vibora, Gancho and Rulo remain separate annotations even though training currently groups them as Overhead.</p>
   <p className="lv-note">These are working review definitions, not a validated coaching standard. A class needs visible evidence. When the contact, bounce or outgoing trajectory is unclear, the reviewer should abstain. A family-level judgment does not prove a subtype.</p>
   <div className="lv-controls"><button className="ui-btn" data-variant="primary" disabled={busy||!annotations.length} onClick={onCreateCollection}>Create all-class review collection</button><span>Includes accepted labels outside the eight-class trainer. No training or AI calls start.</span></div>
  </section>
  <section className="lv-card lvt-section"><div className="lvt-title"><h3>Shot definitions and coverage</h3><label>Find a class<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="e.g. Lob, overhead or wall"/></label></div>
   <div className="lvt-scroll"><table className="lvt-table"><caption className="lvt-caption">Latest accepted annotations · {taxonomyVersion}</caption><thead><tr><th>Detailed class / family</th><th>Accepted labels</th><th>Current training class</th><th>Meaning and evidence</th></tr></thead><tbody>{definitions.map(d=>{
    const mapped=trainingClass(d.name),supported=broadClasses.includes(mapped),count=annotations.filter(a=>a.shot===d.name).length
    return <tr key={d.name}><th scope="row">{d.name}<small className="lvt-block">{d.family}</small></th><td>{count}{count===0&&<small className="lvt-block">No examples yet</small>}</td><td>{supported?mapped:'Review only'}</td><td><p>{d.definition}</p><details><summary>Distinguishing evidence</summary><p>{d.distinguishFrom}</p><p><b>Look for:</b> {d.evidence}</p></details></td></tr>
   })}</tbody></table></div>{!definitions.length&&<p>No classes match that search.</p>}
  </section>
 </>
}
