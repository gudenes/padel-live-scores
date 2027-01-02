import { accessUnavailableResponse } from '@/lib/access-unavailable'
import { NextResponse, type NextRequest, type NextFetchEvent, type NextMiddleware } from 'next/server'
import { auth } from '@/lib/auth'
import { scouterRouteAllowed, staffLanding } from '@/lib/scouting-permissions'

const authenticatedProxy = auth((request) => {
  if (/^\/shared\/report\/(?:[A-Za-z0-9_-]{22}|[A-Za-z0-9_-]{43})$/.test(request.nextUrl.pathname) && ['GET','HEAD'].includes(request.method)) return NextResponse.next()
  if (/^\/api\/shared\/report\/(?:[A-Za-z0-9_-]{22}|[A-Za-z0-9_-]{43})\/verify$/.test(request.nextUrl.pathname) && request.method==='POST') return NextResponse.next()
  if (/^\/s\/[A-Za-z0-9_-]{22}$/.test(request.nextUrl.pathname) && ['GET','HEAD'].includes(request.method)) return NextResponse.next()
  // These handlers enforce their own report-scoped, email-verified visitor session.
  if (/^\/(?:s\/[A-Za-z0-9_-]{22}|shared\/report\/(?:[A-Za-z0-9_-]{22}|[A-Za-z0-9_-]{43}))\/data\/.+$/.test(request.nextUrl.pathname) && ['GET','HEAD'].includes(request.method)) return NextResponse.next()
  if (request.auth?.accessUnavailable) {
    return accessUnavailableResponse(request.nextUrl.pathname.startsWith('/api/'))
  }
  const user = request.auth?.user
  if ((user?.isScouter || user?.isViewer) && !user.isOperator) {
    const path = request.nextUrl.pathname.replace(/\/$/, '') || '/'
    if (['/', '/today', '/login'].includes(path) && request.method === 'GET') {
      return NextResponse.redirect(new URL(staffLanding(user), request.url))
    }
    if (!scouterRouteAllowed(path, request.method, !!user.isViewer)) {
      return path.startsWith('/api/')
        ? NextResponse.json({error:'Your role does not allow this action.'},{status:403})
        : new NextResponse('This page requires administrator access.', {status:403})
    }
  }
  return NextResponse.next()
})
// Lazy Auth.js configuration returns a promise for the wrapped handler. Next.js
// requires the proxy export itself to be a function, not that promise.
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const handler = await authenticatedProxy as unknown as NextMiddleware
  return handler(request, event)
}
export const config = { matcher: ['/((?!api/(?:health|version)/?$|api/mcp(?:/|$)|mcp/authorize(?:/|$)|mcp/chatgpt(?:/authorize|/email|/about|/support|/privacy|/terms)?/?$|brand/rally-web[.]mp4$|\\.well-known/|api/auth|api/provider/(?:player-summaries|match-review|roster-matches|player-directory)/?$|api/provider/movement/?$|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|woff2?)$).*)'] }
