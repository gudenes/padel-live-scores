import { createPublicKey, verify } from 'node:crypto'
import { auth } from '@/lib/auth'
import { snapshot, type Snapshot } from '@/lib/office/snapshot'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }
const empty = (status: number) => new Response(null, { status, headers })

// One admin replica. Keep only the latest signed summary in this process.
// A restart shows “waiting” until the next heartbeat, with no database writes.
let latest: Snapshot | null = null

export async function GET() {
  const session = await auth()
  if (session?.accessUnavailable) return empty(503)
  if (!session?.user) return empty(401)
  if (session.user.isOperator !== true) return empty(403)
  if (latest && Date.now() - latest.sent > 3_600_000) latest = null
  return Response.json(latest, { headers })
}

// The local office can publish status only. A signature never grants read access.
export async function POST(request: Request) {
  const key = process.env.OFFICE_PUBLISHER_SPKI
  const signature = request.headers.get('x-office-signature')
  if (!key || !signature || !/^[\w-]{86}$/.test(signature)) return empty(401)
  const length = Number(request.headers.get('content-length'))
  if (!Number.isInteger(length) || length < 1 || length > 16384) return empty(413)
  if (request.headers.get('content-type') !== 'application/json') return empty(415)
  try {
    const bytes = Buffer.from(await request.arrayBuffer())
    if (bytes.length !== length) return empty(400)
    const publicKey = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' })
    if (publicKey.asymmetricKeyType !== 'ed25519' ||
        !verify(null, bytes, publicKey, Buffer.from(signature, 'base64url'))) return empty(401)
    const result = snapshot.safeParse(JSON.parse(bytes.toString()))
    if (!result.success) return empty(400)
    const { sent } = result.data
    if (Math.abs(Date.now() - sent) > 60_000 || sent <= (latest?.sent ?? 0)) return empty(409)
    latest = result.data
    return empty(204)
  } catch {
    return empty(400)
  }
}
