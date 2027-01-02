import { columnLabel, groups, inScope, metrics } from '@/lib/scouting/intelligence/player-metrics'
import { guide, isGuide, tracking } from '@/lib/scouting/intelligence/guide-metrics'

// Use the same keys as Current in the Players column selector. Presets can
// reuse them and the Reference tab includes superseded and unavailable entries.
export const catalog = groups
  .filter((g) => inScope(g, 'Current'))
  .map((g) => ({
    name: g.name,
    scope: g.scope,
    items: g.keys.map((k) => ({
      key: k,
      name: columnLabel(k),
      rule: isGuide(k) ? guide[k].rule : null,
      help: isGuide(k) ? guide[k].help : metrics[k].help,
      pending: isGuide(k) && tracking(k),
    })),
  }))
export type Catalog = typeof catalog
