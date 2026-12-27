import Image from 'next/image'
import { Preview } from './Preview'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth, signIn, signOut } from '@/lib/auth'
import { listingUrl, issuer, setupPath } from '@/lib/mcp/channel'
import {
  validateAuthorization,
  bindMcpGrant,
  userGrant,
  authorizeUser,
  MCP_ORIGIN,
  OAuthError,
} from '@/lib/mcp/oauth'
import { connected, disconnect } from '@/lib/mcp/account'
import { check } from '@/lib/rate-limit'
import { getClientIp } from '@/lib/client-ip'
import { Setup, Submit, PasswordLogin } from './Controls'

async function verifyOrigin() {
  const h = await headers()
  if (h.get('origin') !== MCP_ORIGIN) throw Error('Please use the original Padel Labs link.')
  return h
}

export async function Connect({ authorization }: { authorization?: URLSearchParams }) {
  const configured = !!(
    process.env.DATABASE_URL &&
    process.env.CHATGPT_MCP_DATABASE_URL &&
    process.env.AUTH_SECRET
  )
  const googleReady = configured && !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET)
  const emailReady = configured && !!process.env.RESEND_API_KEY
  if (!authorization && process.env.NODE_ENV === 'development' && !configured) return <Preview />
  if (authorization) {
    try {
      await validateAuthorization(authorization, 'chatgpt')
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error
      return (
        <>
          <h2>Restart this connection</h2>
          <p>
            The authorization link is incomplete or invalid. Return to ChatGPT and start a new connection.
          </p>
          <a className="ui-btn" data-variant="primary" href={setupPath}>
            Back to setup
          </a>
        </>
      )
    }
  }
  const query = authorization?.toString()
  const target = query ? setupPath + '/authorize?' + query : setupPath
  const session = configured ? await auth() : null
  const user = session?.user
  if (user?.id)
    await bindMcpGrant(user.id, user.mcpEmailVerified ? (user.email ?? undefined) : undefined, 'chatgpt')
  const grant = user?.id ? await userGrant(user.id, 'chatgpt') : undefined
  const listing = listingUrl()
  if (!authorization && listing && !grant)
    return (
      <>
        <h2>Ask in ChatGPT</h2>
        <p>Look up a player’s tournament starts or compare two players without a Padel Labs account.</p>
        <blockquote>How many tournaments did Agustín Tapia play in 2026?</blockquote>
        <a className="ui-btn" data-variant="primary" href={listing} rel="noreferrer">
          Open Padel Labs in ChatGPT ↗
        </a>
        <small>Event histories and participation counts require an invited account.</small>
        {user && (
          <form action={switchUser}>
            <Submit variant="ghost">Sign out and switch account</Submit>
          </form>
        )}
      </>
    )
  const grantId = grant?.id
  async function google() {
    'use server'
    await verifyOrigin()
    if (!googleReady) redirect(target)
    await signIn('google', { redirectTo: target }, { prompt: 'select_account' })
  }
  async function email(form: FormData) {
    'use server'
    const h = await verifyOrigin()
    const address = String(form.get('email') ?? '')
      .trim()
      .toLowerCase()
    if (
      !emailReady ||
      address.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ||
      !check('chatgpt-email:' + (getClientIp(h) ?? 'unknown'), 5, 60000).allowed
    )
      redirect(setupPath + '/email?failed=1')
    let ok = false
    try {
      const next = new URL(
        await signIn('resend', { redirect: false, email: address, redirectTo: target }),
        MCP_ORIGIN,
      )
      ok = next.pathname.endsWith('/verify-request') && !next.searchParams.has('error')
    } catch {
      ok = false
    }
    redirect(setupPath + '/email' + (ok ? '' : '?failed=1'))
  }
  async function switchUser() {
    'use server'
    await verifyOrigin()
    await signOut({ redirectTo: target })
  }
  async function approve() {
    'use server'
    await verifyOrigin()
    const current = await auth()
    if (
      !current?.user?.id ||
      !query ||
      !grantId ||
      (await userGrant(current.user.id, 'chatgpt'))?.id !== grantId
    )
      redirect(target)
    redirect(await authorizeUser(current.user.id, new URLSearchParams(query), 'chatgpt'))
  }
  async function cancel() {
    'use server'
    await verifyOrigin()
    if (!query) redirect(setupPath)
    const request = await validateAuthorization(new URLSearchParams(query), 'chatgpt')
    const url = new URL(request.redirectUri)
    url.searchParams.set('error', 'access_denied')
    url.searchParams.set('iss', issuer)
    if (request.state) url.searchParams.set('state', request.state)
    redirect(url.toString())
  }
  async function unlink() {
    'use server'
    await verifyOrigin()
    const current = await auth()
    if (current?.user?.id && grantId) await disconnect(current.user.id, grantId)
    redirect(setupPath)
  }
  const linked = grantId && !query ? await connected(grantId) : false
  return (
    <>
      {!grant ? (
        user ? (
          <>
            <h2>Check your invitation</h2>
            <p>
              There’s no active invite for <b>{user.email}</b>. Try the invited account or ask your host to
              renew access.
            </p>
          </>
        ) : (
          <>
            <h2>Connect to ChatGPT</h2>
            <p>Sign in with the invited email to access tournament histories and participation counts.</p>
            {googleReady ? (
              <form action={google}>
                <Submit>
                  <Image alt="" width={19} height={19} src="/brand/google.svg" unoptimized />
                  Continue with Google
                </Submit>
              </form>
            ) : (
              <button className="ui-btn" disabled>
                <Image alt="" width={19} height={19} src="/brand/google.svg" unoptimized />
                Continue with Google
              </button>
            )}
            {emailReady && (
              <details>
                <summary>Use an email link instead</summary>
                <form action={email}>
                  <label>
                    Email address
                    <input
                      className="ui-input"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                    />
                  </label>
                  <Submit variant="default">Send sign-in link</Submit>
                </form>
              </details>
            )}
            {configured && <PasswordLogin target={target} />}
            {!configured ? (
              <>
                <small role="status">Sign-in is unavailable on this server.</small>
              </>
            ) : (
              <small>Only your sign-in identity is used. We don’t request Gmail inbox access.</small>
            )}
          </>
        )
      ) : (
        <>
          <span className="ui-pill" data-tone="lime">
            Complimentary · {grant.email}
          </span>
          {query ? (
            <>
              <h2>Allow ChatGPT access?</h2>
              <p>
                ChatGPT can look up professional players, compare tournament starts and list events. It cannot
                edit records or read private scouting data.
              </p>
              <p>
                Padel Labs receives player names and filters. Activity logs record the operation and status,
                without question text or results.
              </p>
              <form action={approve}>
                <Submit>Allow read-only access</Submit>
              </form>
            </>
          ) : (
            <Setup linked={linked} listing={listing} />
          )}
          <small>
            Invitation expires{' '}
            {new Date(grant.expires_at).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
            . {query ? 'Manage access at admin.padelnachos.com/mcp/chatgpt.' : ''}
          </small>
          {linked && (
            <details>
              <summary>Disconnect ChatGPT</summary>
              <p>This stops all ChatGPT connections for this account. You can reconnect while invited.</p>
              <form action={unlink}>
                <Submit variant="danger">Confirm disconnect</Submit>
              </form>
            </details>
          )}
        </>
      )}
      {user && (
        <form action={switchUser}>
          <Submit variant="ghost">Sign out and switch account</Submit>
        </form>
      )}
      {query && (
        <form action={cancel}>
          <Submit variant="ghost">Cancel</Submit>
        </form>
      )}
    </>
  )
}
