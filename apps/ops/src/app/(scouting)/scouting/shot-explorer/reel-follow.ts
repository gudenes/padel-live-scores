import type { Language } from './reel-tactics'

export const branding = [
  ['logo', '@ + logo'], ['handle', 'Handle only'], ['both', 'Logo + handle'], ['off', 'No branding'],
] as const
export const durations = [2, 3.5, 5] as const
export type FollowDraft = {
  brand: typeof branding[number][0]
  duration: typeof durations[number]
  handle: string
  messages: Partial<Record<Language, string>>
}
export const defaultFollow: FollowDraft = { brand: 'logo', duration: 3.5, handle: '@padelnachos', messages: {} }

export function displayHandle(value: string) {
  const name = value.trim().replace(/^@/, '')
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(name) || name.startsWith('.') || name.endsWith('.') || name.includes('..')) return null
  return '@' + name
}

export function defaultMessage(language: Language) {
  return language === 'es' ? 'Síguenos para más' : 'Follow for more'
}

export function outro(draft: FollowDraft, language: Language) {
  if (draft.brand === 'off') return undefined
  const custom = draft.messages[language]?.trim()
  return {
    duration: draft.duration,
    logo: draft.brand !== 'handle',
    handle: draft.brand === 'logo' ? undefined : displayHandle(draft.handle) ?? '@username',
    message: custom || defaultMessage(language),
  }
}
