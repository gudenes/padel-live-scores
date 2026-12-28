import { playerRoundCode } from './player-display'

/** Normalize provider data before selecting a known translation key. */
export function competitionRoundLabel(value: string | null | undefined, t: (key: string) => string): string {
  if (!value) return ''
  const normalized = value.trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ')
  if (normalized === 'championship') return t('rounds.F')
  if (normalized === 'preliminary round') return t('preliminaryRound')
  if (normalized === 'group stage') return t('groupStage')
  if (normalized === '3rd place') return t('thirdPlace')
  const code = playerRoundCode(value)
  return code ? t(`rounds.${code}`) : t('unknown')
}

/** Translate the generic court prefix while preserving the venue/sponsor name. */
export function competitionCourtLabel(value: string | null | undefined, t: (key: string) => string): string {
  return (value ?? '').replace(/^court\b/i, t('court'))
}

export function localizedRegionName(code: string, locale: string): string {
  if (!/^[a-z]{2}$/i.test(code)) return code
  return new Intl.DisplayNames([locale], { type: 'region', fallback: 'code' }).of(code.toUpperCase()) ?? code
}

/** Preserve each provider vocabulary rather than inferring a different position. */
export function competitionPlayerSideLabel(value: string | null | undefined, t: (key: string) => string): string {
  const side = value?.trim().toLowerCase()
  return side && ['drive', 'backhand', 'left', 'right'].includes(side) ? t(side) : t('unknown')
}
