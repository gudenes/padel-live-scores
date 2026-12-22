import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { Button } from '@/components/ui'
import { loginWithGoogle } from './actions'
import { LoginForms } from './LoginForms'
import styles from './login.module.css'

export const metadata = { title: 'Sign in · Padel Labs Admin' }

export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string}>}) {
 const session = await auth()
 if (session?.user) redirect((session.user.isScouter || session.user.isViewer) && !session.user.isOperator ? '/scouting' : '/today')
 const {error} = await searchParams
 return <main className={styles.page}>
  <section className={styles.hero} aria-label="Our purpose"><div className={styles.heroCopy}><h2>You’re building<br/>the future of padel.</h2><p>Where fan passion meets sports science.</p></div></section>
  <section className={styles.login} aria-labelledby="login-title"><div className={styles.content}>
   <div className={styles.brands}><img className={styles.labs} src="/brand/padellabs.png" alt="Padel Labs" width="205" height="51"/></div>
   <h1 id="login-title">Welcome back</h1><p className={styles.intro}>Sign in to your admin workspace.</p>
   {error&&<p role="alert" className={styles.error}>{error==='OAuthAccountNotLinked'
    ? 'Google isn’t linked to this account. Use your password or choose “Email me a sign-in link” below.'
    : 'We couldn’t complete sign-in. Please try again or use the email link below.'}</p>}
   <form action={loginWithGoogle}><Button type="submit" variant="default" className={`ui-btn ${styles.google}`}><img src="/brand/google.svg" alt="" width="19" height="19"/>Continue with Google</Button></form>
   <div className={styles.divider}>or</div>
   <LoginForms/>
   <p className={styles.footer}>Authorized team access.</p>
  </div></section>
 </main>
}
