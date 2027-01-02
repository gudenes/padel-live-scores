import { apply, type TeamId } from '@/lib/scouting/scoring'
import { pressure, type TimelinePoint } from '@/lib/scouting/tracking'
import type { Entry, Point } from './catalog'
import type { Language } from './reel-tactics'

// Recompute the chance and play out the recorded winner. Never award a point
// to the last player to touch the ball just because they made contact.
export function pressureScore(p: TimelinePoint) {
  const { before, after, winner } = p
  if (!before?.config || !after || before.phase === 'finished' || !before.sets.length) return
  const expected = apply(before, { kind: 'point_for', team: winner })
  const chance = pressure(before)
  if (expected.phase !== after.phase || expected.winner !== after.winner ||
      expected.sets.length !== after.sets.length ||
      expected.sets.some((s, i) => s.a !== after.sets[i]?.a || s.b !== after.sets[i]?.b) ||
      expected.currentGame.a !== after.currentGame.a || expected.currentGame.b !== after.currentGame.b ||
      chance.breakPoint !== p.breakPoint || chance.star !== p.star ||
      chance.matchPoint.a !== p.matchPoint?.a || chance.matchPoint.b !== p.matchPoint?.b ||
      chance.setPoint.a !== p.setPoint?.a || chance.setPoint.b !== p.setPoint?.b) return
  const index = before.sets.length - 1
  const tie = before.phase === 'tiebreak' || before.phase === 'super-tiebreak'
  const start = tie ? before.currentGame : before.sets[index]
  const end = after.sets[index]
  return {
    winner, set: index + 1, tie,
    before: start.a + '–' + start.b,
    games: end[winner] + '–' + end[winner === 'a' ? 'b' : 'a'],
    game: before.currentGame.a + '–' + before.currentGame.b,
  }
}

export function pressureStory(point: Point, players: Entry['players'], language: Language) {
  const { stakes, score } = point
  if (!stakes || !score || players.length !== 4) return
  const last = point.items.at(-1)
  if (!last || last.outcome === 'live') return
  const contactTeam: TeamId = last.slot < 2 ? 'a' : 'b'
  if ((last.outcome === 'winner' && contactTeam !== score.winner) ||
      (['forced','unforced'].includes(last.outcome) && contactTeam === score.winner)) return
  const es = language === 'es'
  const names = players.map(p => p.name.trim().split(/\s+/).pop())
  if (names.some(n => !n)) return
  const teams = { a: names.slice(0, 2).join(' / '), b: names.slice(2).join(' / ') }
  if (teams.a === teams.b) return
  const { kind, saved, defending } = stakes
  if ((score.winner === defending) !== saved) return
  const attacking = defending === 'a' ? 'b' : 'a'
  const holder = teams[attacking]
  const winner = teams[score.winner]
  const title = {
    set: es ? 'Bola de set' : 'Set point',
    match: es ? 'Bola de partido' : 'Match point',
    break: es ? 'Punto de break' : 'Break point',
    star: 'Star point',
  }[kind]
  const result = {
    set: saved ? (es ? 'Bola de set salvada' : 'Set point saved') :
      'Set ' + score.set + ' · ' + score.games,
    match: saved ? (es ? 'Bola de partido salvada' : 'Match point saved') :
      (es ? 'Partido ganado' : 'Match won'),
    break: saved ? (es ? 'Break salvado' : 'Break point saved') : (es ? 'Rotura de saque' : 'Break of serve'),
    star: saved ? (es ? 'Mantienen el saque' : 'Serve held') : (es ? 'Rotura de saque' : 'Break of serve'),
  }[kind]
  const label = kind === 'star' ? title : title + ' · ' + holder
  const question = score.tie
    ? (es ? '¿Quién gana con ' : 'Who wins it at ') + score.before + '?'
    : (es ? '¿Quién gana este punto?' : 'Who wins this point?')
  const choices = [teams.a, teams.b]
  const correct = score.winner === 'a' ? 0 : 1
  return { label, winner, result, question, choices, correct, holder, defending: teams[defending] }
}
