// Staff release notes, newest first. Demo figures are illustrative.
export const updates = [
  {
    date: '2027-01-01',
    area: 'Shot Explorer',
    icon: 'film',
    title: 'Switch between shots and moments',
    detail: 'See a single shot or replay the rally that led to it.',
    explanation:
      'Choose Shots to study one contact. Choose Moments to see how the point developed, from the serve to the last ball.',
    modes: ['Shot', 'Full rally'],
    notes: [
      'Isolate the smash to study the finish.',
      'The lob before the smash helps explain the opportunity.',
    ],
  },
  {
    date: '2026-12-30',
    area: 'Match Detail',
    icon: 'odds',
    title: 'Pair win rates in Rally pace',
    detail: 'Compare how each pair performs in short and long rallies.',
    explanation:
      'In Match Detail, open Rally pace to compare both pairs by rally length. The win rate counts points won out of all complete rallies in that shot range. Time between contacts is shown separately.',
    modes: ['1–4 shots', '20+ shots'],
    notes: ['Pair A won 7 of 10 points in short rallies.', 'Pair B won 6 of 10 points in long rallies.'],
  },
  {
    date: '2026-12-29',
    area: 'Players',
    icon: 'users',
    title: 'Sort by rally win rate',
    detail: 'Find who wins more short points or long exchanges.',
    explanation:
      'In Players, open Rallies and sort by win rate for a shot range. Each percentage uses only complete rallies in that range. Check the number of rallies before comparing players.',
    modes: ['0–4 shots', '20+ shots'],
    notes: [
      'Player A leads on short points, winning 12 of 20.',
      'Player B moves ahead on long rallies, winning 15 of 20.',
    ],
  },
] as const
