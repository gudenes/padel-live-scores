// A recommendation is included in this match's read-only totals. It is not
// evidence of a verified touch or an authorization to write official totals.
export type ReviewAnnotation = { call?: string; detail?: string }
export type ReviewAnnotations = Record<number, ReviewAnnotation>

// Accepted scoring judgments remain in the audit history. Only limitations
// of the recording are relevant when inspecting the point or watching it.
export function annotationText(note?: ReviewAnnotation) {
  return note?.detail ? 'ⓘ ' + note.detail : ''
}
