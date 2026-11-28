import {auth,signIn} from '@/lib/auth'
import {headers} from 'next/headers'
import {redirect} from 'next/navigation'
import {validateAuthorization,bindMcpGrant,userGrant,authorizeUser,MCP_ORIGIN} from '@/lib/mcp/oauth'
export const dynamic='force-dynamic'
export const metadata={title:'Connect sports data · Padel Nachos',robots:{index:false,follow:false},referrer:'no-referrer' as const}
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const raw=await searchParams,params=new URLSearchParams()
 for(const [key,value] of Object.entries(raw)){if(Array.isArray(value))for(const v of value)params.append(key,v);else if(value!==undefined)params.set(key,value)}
 let request
 try{request=await validateAuthorization(params)}catch{return <main style={{maxWidth:600,margin:'60px auto',padding:24}}><h1>Unable to connect</h1><p>This connection request is invalid. Start again from your Claude or ChatGPT connector settings.</p></main>}
 const query=params.toString(),returnTo='/mcp/authorize?'+query
 const session=await auth()
 if(session?.user?.id)await bindMcpGrant(session.user.id,session.user.mcpEmailVerified?session.user.email??undefined:undefined)
 const grant=session?.user?.id?await userGrant(session.user.id):undefined
 async function loginGoogle(){'use server';await signIn('google',{redirectTo:returnTo})}
 async function loginEmail(form:FormData){'use server';const email=String(form.get('email')??'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw Error('Enter a valid email.');await signIn('resend',{email,redirectTo:returnTo})}
 async function approve(){'use server';if((await headers()).get('origin')!==MCP_ORIGIN)throw Error('Invalid origin.');const current=await auth();if(!current?.user?.id)throw Error('Sign in again.');redirect(await authorizeUser(current.user.id,new URLSearchParams(query)))}
 async function deny(){'use server';const validated=await validateAuthorization(new URLSearchParams(query));const url=new URL(validated.redirectUri);url.searchParams.set('error','access_denied');url.searchParams.set('iss',MCP_ORIGIN);if(validated.state)url.searchParams.set('state',validated.state);redirect(url.toString())}
 return <main style={{maxWidth:600,margin:'60px auto',padding:24}}>
  <h1>Connect {request.clientName} to Padel Nachos</h1>
  <p>Read player profiles, matches, scores, rankings, statistics and scouting data. This connection cannot change sports records.</p>
  {grant?<><p>Signed in as <strong>{grant.email}</strong>. Allow {request.clientName} to read the sports data your administrator has shared with you?</p><form action={approve}><button className="ui-btn" data-variant="primary">Allow read-only access</button></form></>:<>
   {session?.user&&<p role="status">No active invitation is linked to this verified account yet. Ask your administrator to grant access to {session.user.email}, or verify your invited email below.</p>}
   <p>Sign in with the email your administrator invited.</p>
   <form action={loginGoogle}><button className="ui-btn" data-variant="primary">Continue with Google</button></form>
   <form action={loginEmail} style={{marginTop:20}}><label>Email<input className="ui-input" name="email" type="email" required maxLength={254}/></label><button className="ui-btn">Send sign-in link</button></form>
  </>}
  <form action={deny} style={{marginTop:20}}><button className="ui-btn" data-variant="ghost">Cancel</button></form>
  <p>Your administrator can revoke this connection at any time.</p>
 </main>
}
