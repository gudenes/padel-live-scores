/** The old address remains canonical throughout the secondary-domain trial. */
export const PRIMARY_ADMIN_ORIGIN = 'https://admin.padelnachos.com'
export const ADMIN_ORIGINS = [PRIMARY_ADMIN_ORIGIN, 'https://admin.padellabs.tech'] as const
export function isAdminOrigin(origin: string | null | undefined): boolean {
  return ADMIN_ORIGINS.some(allowed => allowed === origin)
}
export function adminRequestOrigin(headers: Pick<Headers, 'get'>, production: boolean): string {
  const host = headers.get('x-forwarded-host') ?? headers.get('host')
  const protocol = headers.get('x-forwarded-proto') ?? (production ? 'https' : 'http')
  const origin = `${protocol}://${host}`
  if (isAdminOrigin(origin)) return origin
  if (!production) {
    try {
      const url = new URL(origin)
      if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin
    } catch { /* Reject malformed hosts. */ }
  }
  throw new Error('Unrecognized admin host')
}
