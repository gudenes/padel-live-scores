// Shared by the scheduled importer, web and admin entry pipelines.
function tokens(name: string) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean)
}

// A surname, an initial or an overlapping pair of tokens is insufficient.
// Prefer complete names (including reversed order), then a unique same-first-name subset.
export function fipNameGrade(input: string, candidate: string): number {
  const x = tokens(input), y = tokens(candidate)
  if (x.length < 2 || y.length < 2) return 0
  if (x.slice().sort().join(' ') === y.slice().sort().join(' ')) return 2
  if ([...x, ...y].some(t => ['jr', 'sr', 'junior', 'senior'].includes(t))) return 0
  const meaningful = (a: string[]) => new Set(a.filter(t =>
    t.length > 1 && !['de','del','la','da','do','dos','van','von'].includes(t)))
  const a = meaningful(x), b = meaningful(y)
  if (x[0] !== y[0] || Math.min(a.size, b.size) < 2) return 0
  return [...a].every(t => b.has(t)) || [...b].every(t => a.has(t)) ? 1 : 0
}

export function uniqueFipCandidate<T>(
  name: string, rows: T[], label: (r: T) => string, id: (r: T) => string,
): T | 'ambiguous' | undefined {
  let best = 0
  const choices = new Map<string, T>()
  for (const row of rows) {
    const grade = fipNameGrade(name, label(row))
    if (!grade || grade < best) continue
    if (grade > best) choices.clear()
    best = grade
    choices.set(id(row), row)
  }
  return choices.size > 1 ? 'ambiguous' : choices.values().next().value
}

export function sameFipId(a?: string | null, b?: string | null) {
  return !!a && !!b && a.replace(/^fip-/, '') === b.replace(/^fip-/, '')
}
