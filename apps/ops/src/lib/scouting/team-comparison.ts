import {isClutchPoint} from './methodology'
import type {ReportView} from './report-view'
import {decidingPoints} from './deciding-points';
import type {TimelinePoint} from './tracking';
import type {DeuceRule} from './scoring';
import type {teamSummary} from './insights';
export function serviceByPair(service: {won: number; points: number}[]) {
  return [0, 2].map(start => {
    const servers = service.slice(start, start + 2)
    return {
      served: servers.reduce((sum, p) => sum + p.points, 0),
      serviceWins: servers.reduce((sum, p) => sum + p.won, 0),
    }
  })
}

export function teamComparisonRows(teams:ReturnType<typeof teamSummary>,points:TimelinePoint[],scoringRule?:DeuceRule):[string,number,number,string[]?][]{
  const run = (team:'a'|'b') => {
    let r = 0,
      max = 0;
    for (const p of points) {
      r = p.winner === team ? r + 1 : 0;
      max = Math.max(max, r);
    }
    return max;
  };
  const rows:[string,number,number,string[]?][] = [
    ["Points won", teams[0].won, teams[1].won],
    ["Winners", teams[0].winners, teams[1].winners],
    ["Unforced errors", teams[0].unforced, teams[1].unforced],
    ["Forced errors committed", teams[0].forced, teams[1].forced],
    ["Forced errors created", teams[0].created, teams[1].created],
    ["Assists", teams[0].assists, teams[1].assists],
    [
      "Smash points / attempts",
      teams[0].smashPointsWon,
      teams[1].smashPointsWon,
      teams.map((t) => t.smashPointsWon + " / " + t.smashes),
    ],
    [
      "Breaks / opportunities",
      teams[0].breaks,
      teams[1].breaks,
      teams.map((t) => t.breaks + " / " + t.breakPoints),
    ],
    ...decidingPoints(points, scoringRule).map((p):[string,number,number,string[]] => [
      `${p.label} won / opportunities`,
      p.a,
      p.b,
      [p.a, p.b].map(won => `${won} / ${p.total}`),
    ]),
    ["Double faults", teams[0].doubleFaults, teams[1].doubleFaults],
    ["Longest point run", run("a"), run("b")],
  ];
  return rows;
}

/** Identical service, break and clutch denominators for the screen and downloads. */
export function snapshotPairs({ points, teams, service }: Pick<ReportView['scopes'][string], 'points' | 'teams' | 'service'>) {
  const clutch = points.filter(isClutchPoint)
  const totals = serviceByPair(service)
  return teams.map((team, i) => ({
    ...team,
    ...totals[i],
    clutchPoints: clutch.length,
    clutchWon: clutch.filter(p => p.winner === team.team).length,
  }))
}
