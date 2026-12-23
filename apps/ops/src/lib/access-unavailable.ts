// A temporary role lookup failure must never be treated as sign-out or revocation.
export const accessUnavailableMessage = 'We could not verify access. Please retry in a few seconds.'

export function accessUnavailableResponse(api = true) {
  const options = { status: 503, headers: { 'Retry-After': '3', 'Cache-Control': 'private, no-store' } }
  return api
    ? Response.json({ error: accessUnavailableMessage }, options)
    : new Response(accessUnavailableMessage, options)
}
