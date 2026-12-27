'use client'
import {useEffect,useState} from 'react'
import '../team-access/access.css'
import ChatGPTInvitations from './ChatGPTInvitations'
type Grant={id:string;email:string;token_prefix:string;expires_at:string;revoked_at:string|null;last_used_at:string|null}
async function fetchAccess(){
 const response=await fetch('/api/internal/mcp-access',{cache:'no-store'})
 const data=await response.json();if(!response.ok)throw Error(data.error)
 return data as {grants:Grant[];configured:boolean}
}
export default function McpAccess(){
 const [email,setEmail]=useState(''),[grants,setGrants]=useState<Grant[]>([])
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[configured,setConfigured]=useState(false)
 const [credential,setCredential]=useState<{email:string;token:string}|null>(null)
 const [endpoint,setEndpoint]=useState('')
 async function load(){
  const data=await fetchAccess()
  setGrants(data.grants);setConfigured(data.configured)
 }
 useEffect(()=>{
  let mounted=true
  void fetchAccess().then(data=>{if(mounted){setGrants(data.grants);setConfigured(data.configured)}}).catch(e=>{if(mounted)setMessage(e.message)})
  return ()=>{mounted=false}
 },[])
 async function change(address:string,action:'grant'|'rotate'|'revoke'){
  if(action==='rotate'&&!window.confirm(`Replace the token for ${address}? Their current token and OAuth connections will stop working.`))return
  setBusy(true);setMessage('');setCredential(null)
  try{
   const response=await fetch('/api/internal/mcp-access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:address,action})})
   const data=await response.json();if(!response.ok)throw Error(data.error)
   if(data.token){setEndpoint(`${window.location.origin}/api/mcp`);setCredential({email:address,token:data.token})}
   setEmail('');setMessage(action==='revoke'?'Access revoked. Tokens and OAuth connections no longer work.':'Access granted for 90 days. Claude and ChatGPT users can connect using OAuth. The optional manual token is shown once.')
   await load()
  }catch(e){setMessage(e instanceof Error?e.message:'Could not update access.')}
  finally{setBusy(false)}
 }
 return <section className="access-page">
  <h1>MCP data access</h1>
  <p className="intro">Give selected people read-only access to sports data from their AI tools. This does not give them access to the admin.</p>
  <ChatGPTInvitations/>
  <details open={!!credential}><summary>Analyst access · includes private scouting data</summary>
  <p>Only grant this broader access to approved analysts. For the ChatGPT pilot use the complimentary invitation above.</p>
  {!configured&&<p role="status">The MCP database connection is not configured yet. Tokens will work after setup is complete.</p>}
  <div className="ui-panel access-form"><h2>Analyst server for Claude or ChatGPT</h2><p>Server URL: <code>https://admin.padelnachos.com/api/mcp</code></p><p>Choose OAuth authentication and automatic client registration. Sign in with the invited email, then approve read-only access. No client ID, client secret, or copied token is needed.</p></div>
  <form className="ui-panel access-form" onSubmit={e=>{e.preventDefault();void change(email.trim().toLowerCase(),'grant')}}>
   <div className="access-fields"><label>Invitee email<input className="ui-input" type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button className="ui-btn" data-variant="primary" disabled={busy}>Grant analyst access</button></div>
   <p className="role-description">For Claude and ChatGPT, share the server URL below. They sign in with this invited email and approve read-only access. No invitation email is sent. Tokens are available for other MCP clients.</p>
  </form>
  <p className="access-message" role="status">{message}</p>
  {credential&&<section className="ui-panel access-form" aria-label="New access token">
   <h2>Optional token for {credential.email}</h2>
   <label>Server URL<input className="ui-input" style={{width:'100%'}} readOnly value={endpoint}/></label>
   <label>Access token — shown once<input className="ui-input" style={{width:'100%'}} readOnly value={credential.token} onFocus={e=>e.target.select()}/></label>
   <p>Use Streamable HTTP with an Authorization header: <code>Bearer YOUR_TOKEN</code>. For Claude and ChatGPT, use OAuth instead; this token is only for clients configured with custom headers.</p>
   <button type="button" className="ui-btn" onClick={async()=>{try{await navigator.clipboard.writeText(credential.token);setMessage('Token copied. Share it privately.')}catch{setMessage('Select the token above and copy it manually.')}}}>Copy token</button>{' '}
   <button type="button" className="ui-btn" data-variant="ghost" onClick={()=>setCredential(null)}>Hide token</button>
  </section>}
  <div className="ui-panel people-panel"><h2>People with data access</h2>
   {!grants.length&&<p>No access granted yet.</p>}
   {grants.map(grant=>{const active=!grant.revoked_at&&new Date(grant.expires_at)>new Date();return <div className="person-row" key={grant.id}>
    <div className="identity"><strong>{grant.email}</strong><small>{grant.revoked_at?'Revoked':active?'Active':'Expired'} · Expires {new Date(grant.expires_at).toLocaleDateString()}</small>
     <small>Last used: {grant.last_used_at?new Date(grant.last_used_at).toLocaleString():'Never'} · Token {grant.token_prefix}…</small></div>
    <button className="ui-btn" disabled={busy} onClick={()=>void change(grant.email,active?'rotate':'grant')}>{active?'Rotate token':'Grant again'}</button>
    {active&&<button className="ui-btn" data-variant="danger" disabled={busy} onClick={()=>void change(grant.email,'revoke')}>Revoke access</button>}
   </div>})}
  </div>
  <p className="preview-note">Sports data includes player profiles, matches, scores, rankings, statistics, scouting records, teams and equipment. Account credentials, staff identities and internal notes are excluded. Queries cannot edit records. Requests are limited to 60 per minute per token, with up to 200 rows per query; larger datasets can be paginated.</p>
  </details>
 </section>
}
