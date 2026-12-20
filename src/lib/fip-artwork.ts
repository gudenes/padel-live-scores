// Copies of the official calendar artwork from padelfip.com/calendar/?events-year=2027.
// Keep shared art out of cover_image_url so a real event poster always wins.
type Event = {
  starts_at: string | null
  name: string
  level: string | null
  cover_image_url?: string | null
}

export const CUPRA_2027 = '/images/tournaments/fip-2027.webp'

export function tournamentArtwork(event: Event) {
  if (event.cover_image_url) return event.cover_image_url
  if (!event.starts_at?.startsWith('2027-')) return null
  switch (event.level) {
    case 'fip_gold':
    case 'fip_silver':
    case 'fip_bronze':
    case 'fip_platinum':
      return CUPRA_2027
    case 'fip_promises':
      return '/images/tournaments/fip-promises-2027.webp'
    case 'fip_beyond': {
      const tier = event.name.match(/\bB[123]\b/i)?.[0]?.toLowerCase()
      return tier ? `/images/tournaments/fip-beyond-${tier}.webp` : '/images/tournaments/fip-beyond.webp'
    }
    default:
      return null
  }
}
