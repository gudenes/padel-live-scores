export type StaffProfile = {
  account: string
  name: string
  role: 'Administrator' | 'Scouter' | 'Viewer'
}

export function displayName(value: unknown): string {
  if (typeof value !== 'string') return ''
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ')
  if (name.length > 80 || !/[\p{L}\p{N}]/u.test(name) || /[\p{Cc}\p{Bidi_Control}<>@]/u.test(name)) return ''
  return name
}
