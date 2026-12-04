import {NextRequest} from 'next/server'
import {adminRequestOrigin} from './admin-origins'

/** Railway's internal request URL can be localhost even with a public Host. */
export function publicAdminAuthRequest(request: NextRequest, production = process.env.NODE_ENV === 'production') {
  const origin = adminRequestOrigin(request.headers, production)
  const url = new URL(request.url)
  const publicUrl = new URL(origin)
  publicUrl.pathname = url.pathname
  publicUrl.search = url.search
  return new NextRequest(publicUrl, request)
}
