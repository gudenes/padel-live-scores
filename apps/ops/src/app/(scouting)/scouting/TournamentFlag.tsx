import Image from 'next/image'
import { playerFlag } from '@/lib/player-flag'
import css from './matches.module.css'

const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
export function countryName(code?: string | null) {
  const iso = code?.trim().toUpperCase()
  return iso && /^[A-Z]{2}$/.test(iso) ? regions.of(iso === 'UK' ? 'GB' : iso) : undefined
}

export function tournamentTitle(name: string) {
  if (name !== name.toUpperCase()) return name
  return name.replace(/[A-ZÀ-Þ]+/g, (word) =>
    /^(FIP|WPT|PPA|UAE|USA|UK|ATP|QSI|BNL|OCTO|HSBC|BNP|P|II|III|IV)$/.test(word)
      ? word
      : word[0] + word.slice(1).toLowerCase(),
  )
}
export default function TournamentFlag({ country }: { country?: string | null }) {
  const path = playerFlag(country?.trim())
  const name = countryName(country)
  return path && name ? (
    <Image
      className={css.tournamentFlag}
      unoptimized
      src={path}
      width={22}
      height={15}
      alt={name}
      title={name}
    />
  ) : null
}
