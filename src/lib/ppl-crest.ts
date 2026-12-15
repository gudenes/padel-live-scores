/** Selected dark crests need a light treatment on the app background. */
export function needsLightPplCrest(name: string | null | undefined): boolean {
  return ['mexico waves', 'new york atlantics', 'houston volts'].includes(name?.trim().toLowerCase() ?? '')
}
