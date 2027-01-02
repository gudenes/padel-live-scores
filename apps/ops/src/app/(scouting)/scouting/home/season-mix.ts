import { shots } from '@/lib/scouting/shots'
import type { MetricKey, PlayerSummary } from '@/lib/scouting/intelligence/player-metrics'
import { winnerAssists } from '@/lib/scouting/intelligence/winner-assists'
export type Mix = { left: string; right: string; a: number; b: number }
const pair = (left: string, a: number, right: string, b: number): Mix | undefined =>
  Number.isFinite(a + b) && a >= 0 && b >= 0 && a + b > 0 ? { left, a, right, b } : undefined
const share = (a: number, total: number, left: string, right: string) => pair(left, a, right, total - a)
const result = (won: number, total: number, unit = '') => share(won, total, unit + 'won', unit + 'lost')

// Both sides of a bar must use the same sample and units as each other.
export function seasonMix(key: MetricKey, s: PlayerSummary, recent: boolean[]): Mix | undefined {
  const x = s.extra
  const f = (field: string) => s.guide?.[field] ?? 0
  const assists = winnerAssists(s.guide)
  switch (key) {
    case 'M01':
    case 'M02':
    case 'M03':
      return pair('winners', f('winners'), 'forced errors drawn', f('created'))
    case 'M04':
      return share(f('production'), f('pairProduction'), 'own finishes', 'partner finishes')
    case 'M05':
    case 'M06':
    case 'M07':
    case 'M09':
      return pair('winners', f('direct'), 'forced errors drawn', f('drawn'))
    case 'M08':
      return share(f('unforced'), f('misses'), 'unforced errors', 'forced errors')
    case 'M19':
      return share(f('own'), f('pairShots'), 'own shots', 'partner shots')
    case 'M12':
      return share(f('b0') + f('b1'), f('complete'), 'rallies under 10 shots', 'rallies of 10+ shots')
    case 'M13':
    case 'M15':
      return result(f('b1W'), f('b1'), '5–9 shots · ')
    case 'M16':
      return share(f('b1winner1'), f('b1'), 'pair winners', 'other endings')
    case 'M17':
    case 'M43':
      return share(f('timed'), f('complete'), 'timed rallies', 'untimed rallies')
    case 'M44':
    case 'M45':
      return result(f('clutchW'), f('clutch'), 'clutch points ')
    case 'M47':
      return result(f('afterLossW'), f('afterLoss'), 'next points ')
    case 'M49':
      return result(f('servingW'), f('serving'), 'on serve · ')
    case 'M53':
      return share(f('made_smash'), f('finishes'), 'smash finishes', 'other finishes')
    case 'M54':
      return share(f('made_smash'), f('shot_smash'), 'smash finishes', 'other attempts')
    case 'M56':
      return share(f('smO'), f('smH'), 'mapped finishes', 'other mapped attempts')
    case 'M22':
      return share(Math.round(f('net')), Math.round(f('obs')), 's at net', 's outside net zone')
    case 'M23':
      return result(f('endnetW'), f('endnet'), 'at net · ')
    case 'M30':
      return result(f('sep1W'), f('sep1'), '3–<5 m · ')
    case 'M32':
      return result(f('switchW'), f('switchP'), 'after switch · ')
    case 'M52':
      return share(f('contact3SN'), f('contact3S'), 'both at net', 'other positions')
    case 'M41':
      return share(f('replyOK'), f('reply'), 'tracked replies', 'other replies')
    case 'M25':
    case 'M27':
    case 'M28':
    case 'M29':
      return share(Math.round(f('obs')), Math.round(f('pilotSeconds')), 's observed', 's unobserved')
    case 'M31':
    case 'M33':
    case 'M35':
    case 'M36':
    case 'M37':
    case 'M38':
    case 'M40':
    case 'M42':
      return share(f('full'), f('pilotPoints'), 'complete paths', 'other rallies')
    case 'setupAssists':
    case 'setupShare':
    case 'setupPer100':
    case 'sequenceAssists':
    case 'sequencePer100':
      return assists.setup !== null && assists.sequence !== null
        ? share(assists.setup, assists.sequence, 'credited setups', 'other sequences')
        : share(assists.reviewed, assists.sequence ?? 0, 'reviewed sequences', 'pending review')
    case 'assistMatches':
      return share(assists.matches, s.matches, 'eligible matches', 'other matches')
    case 'record':
    case 'winRate':
    case 'wins':
    case 'losses':
      return pair('wins', s.wins, 'losses', s.losses)
    case 'form':
      return result(recent.filter(Boolean).length, recent.length, 'matches ')
    case 'scouted':
    case 'inProgress':
      return share(s.inProgress, s.matches, 'in progress', 'completed')
    case 'partial':
      return share(s.partial, s.matches, 'partial sessions', 'other sessions')
    case 'duration':
      return share(s.durationSamples, s.matches, 'timed matches', 'other matches')
    case 'balance':
      return pair('winners', s.winners, 'unforced errors', s.unforced)
    case 'saved':
    case 'faced':
      return share(s.breakSaved, s.breakFaced, 'breaks saved', 'breaks conceded')
    case 'breaks':
    case 'chances':
      return share(s.breakWon, s.breakTotal, 'converted', 'chances missed')
    case 'deciders':
      return result(s.goldenWon + s.starWon, s.goldenTotal + s.starTotal, 'deciders ')
    case 'golden':
      return result(s.goldenWon, s.goldenTotal)
    case 'stars':
      return result(s.starWon, s.starTotal)
    case 'smashes':
    case 'smashRate':
    case 'smashWins':
    case 'smash':
      return share(s.smashWinners, s.smashes, 'smash winners', 'other attempts')
    case 'recovered':
    case 'recoveredRate':
      return share(s.recovered, s.smashes, 'rival recoveries', 'other attempts')
  }
  if (!x) return
  switch (key) {
    case 'points':
    case 'pointRate':
      return result(x.pointsWon, s.points, 'points ')
    case 'sets':
      return result(x.setsWon, x.sets, 'sets ')
    case 'thirds':
      return result(x.thirdsWon, x.thirds, 'third sets ')
    case 'comebacks':
      return share(x.comebacks, x.firstLost, 'comebacks', 'losses after set one')
    case 'tiebreak':
      return result(x.tiesWon, x.ties, 'tiebreaks ')
    case 'errors':
    case 'unforced':
    case 'forced':
    case 'forcedRate':
      return pair('unforced errors', s.unforced, 'forced errors', x.forced)
    case 'totalWinners':
    case 'winners':
    case 'created':
    case 'createdRate':
      return pair('winners', s.winners, 'forced errors drawn', x.created)
    case 'recovery':
    case 'recoveryRate':
      return share(x.recovery, s.winners, 'recovery winners', 'other winners')
    case 'smashRecovery':
      return share(s.recoveryWinners, s.winners, 'smash recoveries', 'other winners')
    case 'smashErrors':
    case 'smashErrorRate':
      return share(x.smashErrors, s.smashes, 'smash errors', 'other attempts')
    case 'smashCreated':
    case 'smashPoints':
      return pair('smash winners', s.smashWinners, 'forced errors drawn', x.smashCreated)
    case 'volley':
    case 'lob':
    case 'bandeja':
    case 'vibora':
    case 'bajada':
    case 'wall':
    case 'groundstroke':
    case 'returnWinners':
    case 'serve':
    case 'drop': {
      const tag = key === 'returnWinners' ? 'return' : key
      return share(x[tag], s.winners, shots[tag].toLowerCase() + ' winners', 'other winners')
    }
    case 'volleyUE':
    case 'lobUE':
    case 'returnUE':
    case 'wallUE':
      return share(
        x[key],
        s.unforced,
        shots[key.slice(0, -2) as keyof typeof shots].toLowerCase() + ' UEs',
        'other UEs',
      )
  }
}
