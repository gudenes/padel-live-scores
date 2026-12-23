// apps/ops/src/lib/auth.ts
// Auth.js v5 — Google + Resend magic-link + Credentials (email + password).
// JWT session strategy: required because Credentials provider doesn't create
//   database session rows in Auth.js v5. PostgresAdapter is still used for
//   user / account / verification_token persistence.
// Trade-off vs the original spec: cross-subdomain session sharing with the
//   main app (which uses database sessions) does not work — admins log into
//   admin.padelnachos.com and padelnachos.com separately. Acceptable for an
//   internal ops tool with a small user set.
// Session callback enriches with isOperator (see operators.ts).

import NextAuth from 'next-auth'
import {headers} from 'next/headers'
import {adminRequestOrigin, PRIMARY_ADMIN_ORIGIN} from './admin-origins'
import { approveScoutGoogleSignIn } from './scout-google-link'
import { sessionCookie } from './auth-cookie'
import Google from 'next-auth/providers/google'
import Resend from 'next-auth/providers/resend'
import Credentials from 'next-auth/providers/credentials'
import { verifyPassword } from './password'
import { check as rateLimitCheck } from './rate-limit'
import { getClientIp } from './client-ip'
import { bindScoutingGrant, sessionRole } from './staff-access'
import { sendSignInEmail } from './email/sign-in'
import PostgresAdapter from '@auth/pg-adapter'
import { pgPool } from './db'

export const { handlers, auth, signIn, signOut } = NextAuth(async request => {
  const origin = adminRequestOrigin(request?.headers ?? await headers(), process.env.NODE_ENV === 'production')
  const cookie = sessionCookie(process.env.NODE_ENV === 'production',origin)
  return {
  adapter: PostgresAdapter(pgPool()),
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
    }),
    Resend({
      apiKey: process.env.RESEND_API_KEY!,
      from: process.env.AUTH_EMAIL_FROM?.trim() || 'PadelNachos Admin <admin@padelnachos.com>',
      async sendVerificationRequest({ identifier: email, url }) {
        await sendSignInEmail({to:email,url})
      },
    }),
    Credentials({
      name: 'Password',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(creds, req) {
        const email = String(creds?.email ?? '').toLowerCase().trim()
        const password = String(creds?.password ?? '')
        if (!email || !password) return null

        // Soft rate limit per IP (best-effort; see rate-limit.ts caveat).
        // getClientIp() prefers `cf-connecting-ip`: behind Cloudflare the
        // first `x-forwarded-for` entry is client-supplied, so keying the
        // login limiter on it would make brute-forcing unlimited.
        const ip = getClientIp(req?.headers) ?? 'unknown'
        const limit = rateLimitCheck(`login:${ip}`, 5, 15 * 60_000)
        if (!limit.allowed) {
          throw new Error('TOO_MANY_ATTEMPTS')
        }

        const { rows } = await pgPool().query(
          'select id, email, name, image, password_hash from public.users where email = $1 limit 1',
          [email],
        )
        if (rows.length === 0) return null
        const user = rows[0] as {
          id: string
          email: string
          name: string | null
          image: string | null
          password_hash: string | null
        }
        const ok = await verifyPassword(password, user.password_hash)
        if (!ok) return null
        return { id: user.id, email: user.email, name: user.name, image: user.image }
      },
    }),
  ],
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  callbacks: {
    async signIn({ account, profile }) {
      const hasSessionCookie = request?.cookies.getAll().some(({name}) =>
        name === cookie.name || name.startsWith(cookie.name + '.')) ?? false
      return approveScoutGoogleSignIn({ account, profile, hasSessionCookie })
    },
    // JWT callback fires on every request. On initial sign-in `user` is
    // populated and we copy its id onto the token; subsequent calls only get
    // `token`. This is the canonical JWT-strategy pattern.
    async jwt({ token, user, account, profile }) {
      if (user?.id) {
        token.userId = user.id
        token.mcpEmailVerified = (account?.provider === 'google' && profile?.email_verified === true) || account?.provider === 'resend'
        await bindScoutingGrant(user.id, account?.provider === 'google' && profile?.email_verified === true)
      }
      return token
    },
    // Session callback runs on every auth() call. We pull userId from the
    // signed JWT, then enrich with the operator flag (one indexed probe).
    async session({ session, token }) {
      const userId = typeof token.userId === 'string' ? token.userId : undefined
      if (userId && session.user) {
        session.user.id = userId
        session.user.mcpEmailVerified = token.mcpEmailVerified === true
        // Auth.js clears the session cookie if this callback throws. A failed
        // role read is not evidence that the signed identity is invalid.
        let role
        try {
          role = await sessionRole(userId)
        } catch {
          console.warn('Admin role lookup unavailable. Access withheld.')
          session.accessUnavailable = true
          role = null
        }
        session.user.isOperator = role === 'admin'
        session.user.isScouter = role === 'scouter'
        session.user.isViewer = role === 'viewer'
      }
      return session
    },
  },
  cookies: {sessionToken:cookie},
  // Google keeps its existing registered callback; signed OAuth state returns to the initiating host.
  redirectProxyUrl: process.env.NODE_ENV === 'production' ? PRIMARY_ADMIN_ORIGIN + '/api/auth' : undefined,
  trustHost: true,
  }
})
