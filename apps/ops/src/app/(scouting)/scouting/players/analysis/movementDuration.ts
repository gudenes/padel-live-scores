export function mappedTime(sec: number) {
  if (sec < 10) return sec.toFixed(1) + ' s'
  const total = Math.round(sec)
  if (total < 60) return total + 's'
  return Math.floor(total / 60) + 'm ' + (total % 60) + 's'
}
export function totalTime(sec: number) {
  const minutes = Math.round(sec / 60)
  return Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm'
}
