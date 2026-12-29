// A recommendation is included in this match's read-only totals. It is not
// evidence of a verified touch or an authorization to write official totals.
export type ReviewAnnotation = { call?: string; detail?: string }
export type ReviewAnnotations = Record<number, ReviewAnnotation>

export function annotationText(note?: ReviewAnnotation) {
  return [note?.call && 'Judgment call · ' + note.call, note?.detail && 'ⓘ ' + note.detail]
    .filter(Boolean).join(' · ')
}
export function annotationCounts(notes: ReviewAnnotations) {
  const values = Object.values(notes)
  return {
    calls: values.filter(note => note.call).length,
    detailOnly: values.filter(note => note.detail && !note.call).length,
  }
}
