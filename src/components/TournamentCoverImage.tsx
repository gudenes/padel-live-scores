'use client'

// Shared cover-image renderer used by every surface that displays a
// tournament's cover_image_url. Single internal strategy: cover crop
// biased to the top of the source image (FIP posters reliably place
// players + tier badge in the upper half).
//
// Returns null when `src` is missing — consumers continue to render
// their existing tier-gradient fallback underneath this component.

import Image from 'next/image'
import { CUPRA_2027 } from '@/lib/fip-artwork'
import { useState } from 'react'

interface Props {
  src: string | null | undefined
  alt: string
  /**
   * Where this image is rendered. Future-proofing knob; currently a
   * documentation aid since both variants share the same treatment.
   * - `tile-portrait` → 178×240 carousel card
   * - `hero` → 360×260-ish hero card / large surface
   */
  variant: 'tile-portrait' | 'hero'
  /** Forwarded to next/image. Should match the rendered container width. */
  sizes: string
  /** Forwarded to next/image. Default false — only above-the-fold heroes opt in. */
  priority?: boolean
  /**
   * Which part of the source survives the crop.
   *
   * Defaults to `top`, which is right for FIP posters: they reliably place
   * players and the tier badge in the upper half.
   *
   * It is wrong for a photograph. The Pro Padel League ships portrait event
   * photos — a 496x820 New York skyline — and a top crop of that is sky with
   * the tip of one building. Their own site renders the same file centred and
   * the skyline reads perfectly, so the framing, not the image, was the
   * problem.
   */
  focal?: 'top' | 'center'
}

export default function TournamentCoverImage({
  src,
  alt,
  variant,
  sizes,
  priority = false,
  focal = 'top',
}: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (!src || src === failedSrc) return null
  // Milan's tall poster has a sponsor strip above the players. Move the
  // hero crop down so all five faces sit above the title overlay.
  const milanHero = variant === 'hero' && /\/2025\/12\/MILANO-P1\.jpeg(?:[?#]|$)/.test(src)
  // Keep the federation mark above the tournament title in wide headers.
  const position = variant === 'hero' && src === CUPRA_2027
    ? 'center 18%'
    : focal === 'center' ? 'center' : milanHero ? 'center 25%' : 'center top'
  return (
    <Image
      src={src}
      onError={() => setFailedSrc(src)}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      style={{ objectFit: 'cover', objectPosition: position }}
    />
  )
}
