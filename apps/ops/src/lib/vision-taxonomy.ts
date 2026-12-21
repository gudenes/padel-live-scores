// Single source for Lab contact labels, Vision uploads and reference groups.
// The classifier may collapse leaves for training. Never use its buckets here.
export const shotTypes = [
  'Unknown',
  'Serve',
  'Groundstroke',
  'Volley',
  'Lob',
  'Smash',
  'Bandeja',
  'Vibora',
  'Chiquita',
  'Block',
  'Bajada',
  'Gancho',
  'Rulo',
  'Contrapared',
  'Other',
] as const
export const sides = ['Unknown', 'Forehand', 'Backhand'] as const
export const contexts = ['Standard', 'Slice', 'Back wall', 'Side wall'] as const
export const taxonomyVersion = 'vision-contact-1'
export const libraryShots = [
  'Bandeja',
  'Smash',
  'Forehand',
  'Backhand',
  'Slice forehand',
  'Slice backhand',
  'Forehand volley',
  'Backhand volley',
  'Lob',
  'Serve',
  'Return of serve',
  'Back wall · forehand',
  'Back wall · backhand',
  'Side wall · forehand',
  'Side wall · backhand',
  'Vibora',
  'Chiquita',
  'Block',
  'Bajada',
  'Gancho',
  'Rulo',
  'Contrapared',
  'Other',
  'Unknown',
] as const
export const teachingRoles = [
  'Unclassified',
  'Gold reference',
  'Supporting example',
  'Correction',
  'Error',
] as const
export const strokeKeys = [
  ['Smash', 'Q'],
  ['Volley', 'W'],
  ['Vibora', 'E'],
  ['Bandeja', 'A'],
  ['Groundstroke', 'S'],
  ['Lob', 'D'],
  ['Chiquita', 'F'],
  ['Block', 'G'],
  ['Bajada', 'H'],
  ['Gancho', 'T'],
  ['Rulo', 'Y'],
  ['Contrapared', 'U'],
  ['Serve', '5'],
  ['Other', '4'],
] as const satisfies readonly (readonly [(typeof shotTypes)[number], string])[]
const spanish: Record<(typeof shotTypes)[number], string> = {
  Unknown: 'Golpe por identificar',
  Serve: 'Saque',
  Groundstroke: 'Golpe de fondo',
  Volley: 'Volea',
  Lob: 'Globo',
  Smash: 'Remate',
  Bandeja: 'Bandeja',
  Vibora: 'Víbora',
  Chiquita: 'Chiquita',
  Block: 'Bloqueo',
  Bajada: 'Bajada de pared',
  Gancho: 'Gancho',
  Rulo: 'Rulo',
  Contrapared: 'Contrapared',
  Other: 'Otro golpe',
}
const processors: Record<string, string> = {
  Serve: 'saque',
  Volley: 'volea',
  Smash: 'remate',
  Bandeja: 'bandeja',
  Vibora: 'vibora',
  Rulo: 'remate_liftado',
  Bajada: 'bajada',
}
export function contact(
  shot: string,
  side: string,
  role = 'Unknown',
  variant = 'Standard',
) {
  const leaf = shotTypes.find((v) => v === shot)
  if (
    !leaf ||
    !sides.some((v) => v === side) ||
    !contexts.some((v) => v === variant)
  )
    throw Error('Invalid shot classification.')
  if (variant === 'Slice' && shot !== 'Groundstroke')
    throw Error('Slice requires a groundstroke.')
  const shotRole =
    shot === 'Serve' ? 'Serve' : role === 'Serve' ? 'Unknown' : role
  const returning = shotRole === 'Return of serve'
  const known = side !== 'Unknown'
  const flank = side === 'Backhand' ? 'revés' : 'derecha'
  const wall = variant === 'Back wall' || variant === 'Side wall'
  const slice = variant === 'Slice'
  const bare = leaf === 'Unknown' && (returning || wall)
  const base = bare
    ? ''
    : leaf === 'Groundstroke' && known
      ? side
      : known && ['Volley', 'Lob', 'Block'].includes(leaf)
        ? side + ' ' + leaf.toLowerCase()
        : leaf + (known ? ' · ' + side.toLowerCase() : '')
  let label = slice ? 'Slice ' + base.toLowerCase() : base
  let es = bare
    ? ''
    : leaf === 'Groundstroke' && known
      ? side === 'Backhand'
        ? 'Revés'
        : 'Derecha'
      : spanish[leaf] + (known ? ' de ' + flank : '')
  if (slice) es += ' con corte'
  if (wall) {
    label =
      variant + ' · ' + (base || (known ? side.toLowerCase() : 'unspecified'))
    es =
      (variant === 'Back wall' ? 'Pared de fondo' : 'Pared lateral') +
      (es ? ' · ' + es : known ? ' de ' + flank : '')
  }
  if (returning) {
    label =
      (known && !label ? side + ' return of serve' : 'Return of serve') +
      (label ? ' · ' + label : '')
    es = 'Resto' + (es ? ' · ' + es : known ? ' de ' + flank : '')
  }
  const id = [
    returning ? 'return' : '',
    variant === 'Standard' ? '' : variant,
    bare ? '' : leaf,
    side,
  ]
    .filter(Boolean)
    .join('.')
    .toLowerCase()
    .replaceAll(' ', '-')
  const processor =
    leaf === 'Groundstroke' && known
      ? side === 'Backhand'
        ? 'reves'
        : 'derecha'
      : (processors[leaf] ?? 'otro')
  return {
    version: taxonomyVersion,
    id,
    shot: leaf,
    side,
    shotRole,
    variant,
    label,
    es,
    processor,
  }
}
export function fixedSide(name: string) {
  if (/\bbackhand\b/i.test(name)) return 'backhand' as const
  if (/\bforehand\b/i.test(name)) return 'forehand' as const
}
export function libraryContact(c: { shot: string; side: string }) {
  const { shot } = c
  const side =
    c.side === 'forehand'
      ? 'Forehand'
      : c.side === 'backhand'
        ? 'Backhand'
        : 'Unknown'
  const wall = shot.startsWith('Back wall')
    ? 'Back wall'
    : shot.startsWith('Side wall')
      ? 'Side wall'
      : null
  const variant = wall ?? (shot.startsWith('Slice ') ? 'Slice' : 'Standard')
  const returning = shot === 'Return of serve'
  const leaf =
    returning || wall
      ? 'Unknown'
      : shot.endsWith(' volley')
        ? 'Volley'
        : fixedSide(shot)
          ? 'Groundstroke'
          : shot
  return contact(leaf, side, returning ? shot : 'Unknown', variant)
}
export function captureOptions() {
  const rows = shotTypes.flatMap((shot) =>
    sides.map((side) => contact(shot, side)),
  )
  for (const side of sides) {
    rows.push(contact('Unknown', side, 'Return of serve'))
    for (const wall of ['Back wall', 'Side wall'])
      rows.push(contact('Unknown', side, 'Unknown', wall))
    rows.push(contact('Groundstroke', side, 'Unknown', 'Slice'))
  }
  return rows
}
