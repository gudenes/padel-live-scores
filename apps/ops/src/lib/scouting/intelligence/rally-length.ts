import type { Facts } from './guide-facts'

export const rallyBands = ['0–4', '5–9', '10–14', '15–19', '20+']

// A band describes the final length of the entire point, including the valid serve.
// Allocate tenths across the five shares so their displayed sum is always 100%.
export function rallyLength(f?: Facts) {
  if (!f?.complete) return null
  const bands = rallyBands.map((label, index) => {
    const total = f['b' + index] || 0
    const won = f['b' + index + 'W'] || 0
    const own = f['b' + index + 'Own'] || 0
    const direct = f['b' + index + 'Direct'] || 0
    return {
      label,
      own,
      direct,
      winnersPer100: own ? (100 * direct) / own : null,
      total,
      won,
      winRate: total ? (100 * won) / total : null,
      tenths: Math.floor((1000 * total) / f.complete),
      remainder: (1000 * total) % f.complete,
    }
  })
  if (bands.reduce((n, b) => n + b.total, 0) !== f.complete) return null
  const extra = 1000 - bands.reduce((n, b) => n + b.tenths, 0)
  for (const band of [...bands].sort((a, b) => b.remainder - a.remainder).slice(0, extra)) band.tenths++
  return bands
}
