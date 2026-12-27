'use client'
import Image from 'next/image'
import { useState } from 'react'
import { playerFlag } from '@/lib/player-flag'
import css from './matches.module.css'

export default function MatchPortrait({
  name,
  photo,
  country,
  category,
}: {
  name: string
  photo?: string | null
  country?: string | null
  category?: string | null
}) {
  const [broken, setBroken] = useState('')
  const flag = playerFlag(country?.trim())
  return (
    <span className={css.portrait} data-match-portrait="" data-category={category}>
      {photo && broken !== photo ? (
        <Image
          unoptimized
          width={88}
          height={88}
          src={photo}
          alt=""
          className={css.face}
          loading="lazy"
          onError={() => setBroken(photo)}
        />
      ) : (
        <span aria-hidden="true">
          {name
            .split(/\s+/)
            .slice(0, 2)
            .map((s) => s[0])
            .join('')}
        </span>
      )}
      {flag && (
        <Image
          unoptimized
          width={26}
          height={18}
          className={css.flag}
          src={flag}
          alt={country || ''}
          title={country || ''}
        />
      )}
    </span>
  )
}
