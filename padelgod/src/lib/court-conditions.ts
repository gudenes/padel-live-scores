// Keep venue_type as FIP's description (including counts and court assignments).
// This projection is also used in the admin client, so keep it dependency-free.
export const COURT_CONDITIONS = ['Indoor', 'Outdoor', 'Covered', 'Mixed', 'Unknown'] as const;
export type CourtCondition = typeof COURT_CONDITIONS[number];

export function courtCondition(value: string | null | undefined): CourtCondition {
  if (!value) return 'Unknown';
  // A few older imports contain the entire information block.
  const text = (value.split(/court conditions?\s*:/i).pop() ?? '')
    .split(/outside game\s*:/i)[0]!.trim().toLowerCase();
  if (text === 'mixed') return 'Mixed';
  if (/^(?:inside|interior)$/.test(text)) return 'Indoor';
  if (/^(?:outside|exterior|al aire libre)$/.test(text)) return 'Outdoor';
  if (/^(?:semi[- ]?)?cubiert[ao]s?$/.test(text)) return 'Covered';
  // "Covered (outdoor)" describes a single type, unlike "outdoor / covered".
  const types = text
    .replace(/covered\s*\(outdoor\)|outdoor\s*\(covered roof\)/g, 'covered')
    .replace(/(\d)(?=indoor|outdoor|covered)/g, '$1 ');
  const indoor = /\bindoors?\b/.test(types);
  const outdoor = /\boutdoors?\b/.test(types);
  const covered = /\b(?:semi[- ]?)?covered\b/.test(types);
  if ([indoor, outdoor, covered].filter(Boolean).length > 1) return 'Mixed';
  return indoor ? 'Indoor' : outdoor ? 'Outdoor' : covered ? 'Covered' : 'Unknown';
}

// FIP uses both a dedicated overview field and labelled lines in General info.
// Preserve line breaks so a missing value cannot swallow the next field, e.g.
// Outside Game (the out-of-court play rule), a hotel room type or an address.
export function parseCourtConditions(html: string): string | null {
  const lines = html
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<\/?(?:br|p|div|li|tr|td|th)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:nbsp|#160|#x0*a0);/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#(?:8211|8212);/g, '–')
    .replace(/&#(?:47|x2f);/gi, '/')
    .split(/\r?\n/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const values = new Map<CourtCondition, string>();
  let matchCourts: string | null = null;
  for (const [i, line] of lines.entries()) {
    // Older pages sometimes put the environment next to the competition court count.
    // Practice courts can have a different environment and never supply this value.
    const count = /^number of match courts:\s*(\d+\s*\(?(?:indoor|outdoor|covered)\)?(?:\s*\+\s*\d+\s*(?:indoor|outdoor|covered))?)$/i.exec(line);
    if (count) matchCourts = count[1]!.toLowerCase();
    const label = /^(?:[▪•-]\s*)?(?:court conditions?|court codictions|venue type|tipo de pista|condiciones de (?:la )?pista)\b\s*:?\s*(.*)$/i.exec(
      line.replace(/^number of match courts:.*?(?=court conditions?:)/i, ''),
    );
    if (!label) continue;
    const value = (label[1] || lines[i + 1] || '')
      .split(/\s+(?:outside game|outdoor game|prize money|number of (?:practice|match) courts)\b/i)[0]!
      .trim().toLowerCase().replace(/^\/\s*/, '');
    if (!value || value.length > 150 || /\?|\b(?:no|not|tbc|tbd|hotel|room|pool|bed|undecided)\b/.test(value)) continue;
    if (value.replace(/\b(?:cc|sc):/g, '').includes(':')) continue;
    const category = courtCondition(value);
    if (category !== 'Unknown' && !values.has(category)) values.set(category, value);
  }
  // Contradictory labels are not evidence of a multi-court event.
  if (values.size === 0) return matchCourts;
  if (matchCourts && !values.has(courtCondition(matchCourts))) return null;
  return values.size === 1 ? values.values().next().value ?? null : null;
}

export function fipEventSlugFromUrl(url: string | null | undefined): string | null {
  return url?.match(/^https:\/\/(?:www\.)?padelfip\.com\/(?:es\/)?events\/([a-z0-9_-]+)\/?(?:[?#].*)?$/i)?.[1] ?? null;
}
