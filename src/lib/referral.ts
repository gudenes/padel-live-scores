export async function resolveInviterByCode(code: string): Promise<{
  display_name: string | null
  avatar_url: string | null
} | null> {
  if (!/^[a-z0-9]{6}$/i.test(code)) return null
  try {
    const response = await fetch('/api/inviter?code=' + encodeURIComponent(code), { cache: 'no-store' })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}
