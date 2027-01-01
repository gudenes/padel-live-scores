import { labels, outcomes, type Clip } from './catalog'

const longRally = (c: Clip) => c.point.items.length >= 12
const secondsFor = (c: Clip) => Math.max(1, Math.round(c.point.end - c.point.start))

export function runtime(c: Clip) {
  const seconds = secondsFor(c)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function momentCaption(c: Clip, highlight?: string) {
  const name = c.outcome === 'live' ? '' : c.name.split(' ').at(-1)
  const shot = labels[c.shot] ?? c.shot
  const label = highlight || c.point.pressure || (c.point.recovery && 'Smash recovery')
  if (!label && longRally(c)) {
    const finish = c.outcome === 'winner' ? shot + ' winner' : outcomes[c.outcome]
    return { title: c.point.items.length + '-shot rally', detail: [name, finish].filter(Boolean).join(' · ') }
  }
  const title =
    label || (c.outcome === 'winner' ? shot + ' winner' : outcomes[c.outcome] || 'Rally ' + c.point.number)
  return { title, detail: [rallyLength(c), name].filter(Boolean).join(' · ') }
}

export function rallyLength(c: Clip) {
  const n = c.point.items.length
  return n + (n === 1 ? ' shot' : ' shots')
}

export const lengths = ['All', 'Under 15s', '15–29s', '30s+'] as const
export type Length = (typeof lengths)[number]
export function durationGroup(c: Clip): Length {
  const seconds = secondsFor(c)
  return seconds < 15 ? 'Under 15s' : seconds < 30 ? '15–29s' : '30s+'
}

export function momentGroups(clips: Clip[]) {
  // The last indexed contact supplies the still. The entire point supplies
  // playback bounds, even if the scorer didn't time the final contact.
  const rallies = clips.filter((c) => c.index === c.point.items.at(-1)?.index)
  const long = rallies
    .filter(longRally)
    .sort(
      (a, b) =>
        b.point.items.length - a.point.items.length ||
        b.point.end - b.point.start - (a.point.end - a.point.start),
    )
  return {
    'Long rallies': long,
    'Pressure points': rallies.filter((c) => c.point.pressure),
    'Smash recoveries': rallies.filter((c) => c.point.recovery),
    'Winning finishes': rallies.filter((c) => c.outcome === 'winner'),
    'All rallies': rallies,
  }
}
