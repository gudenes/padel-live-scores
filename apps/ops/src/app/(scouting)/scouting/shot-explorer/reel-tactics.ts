import { shots, spanishShots, type Shot } from '@/lib/scouting/shots'
import type { Entry, Point } from './catalog'
import { fps } from './reel-model'

export type Language = 'en' | 'es'
export type Hit = { index?: number; frame: number; player: string; label: string; shot: string; outcome: string }

export function contacts(point: Point, players: Entry['players'], from: number, to: number, lang: Language) {
  const names = lang === 'es' ? spanishShots : shots
  return point.items.flatMap(({ index, time, slot, shot, outcome }) => {
    const frame = Math.round(time * fps)
    if (frame < from || frame >= to) return []
    const player = players[slot]?.name.trim().split(/\s+/).pop() || ''
    const label = Object.hasOwn(names, shot) && shot !== 'other'
      ? names[shot as Shot] : lang === 'es' ? 'Golpe' : 'Shot'
    return [{ index, frame, player, label, shot, outcome }]
  }).sort((a, b) => a.frame - b.frame)
}

export function recent(hits: Hit[], frame: number) {
  return hits.filter(h => h.frame <= frame).slice(-3)
}

export function postCaption(hits: Hit[], lang: Language) {
  const es = lang === 'es'
  const sequence = hits.slice(-3)
  const finish = sequence.at(-1)
  if (!finish) return ''
  const chain = sequence.map(h => [h.player, h.label.toLowerCase()].filter(Boolean).join(' · ')).join(' → ')
  const question = sequence.some(h => h.shot === 'lob') && sequence.length > 1
    ? es ? '¿Qué cambia con el globo?' : 'How does the lob change the point?'
    : sequence.length < 2
      ? es ? '¿Qué habrías jugado aquí?' : 'What would you play here?'
      : es ? '¿En qué golpe cambia el punto?' : 'Which shot changes the point?'
  const result = finish.outcome === 'winner' && finish.player
    ? es ? 'Golpe ganador de ' + finish.player + '.' : finish.player + ' hits the winner.'
    : finish.outcome === 'unforced' ? es ? 'Error no forzado.' : 'Unforced error.'
    : finish.outcome === 'forced' ? es ? 'Error forzado.' : 'Forced error.' : ''
  return [question, [chain, result].filter(Boolean).join('\n'), es ? '#Pádel #Táctica' : '#Padel #PadelTactics'].join('\n\n')
}
