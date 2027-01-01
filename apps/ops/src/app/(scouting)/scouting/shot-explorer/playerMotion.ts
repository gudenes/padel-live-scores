// The native dialog sits in the browser's top layer. Its video and the source
// thumbnail can therefore be matched using viewport coordinates, even inside
// a horizontally scrolled row or a compact sidebar.
export function animatePlayer(dialog: HTMLDialogElement, source: HTMLElement | undefined, closing = false) {
  if (!dialog.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null

  const card = source?.isConnected ? source.getBoundingClientRect() : null
  const video = dialog.querySelector('video')?.getBoundingClientRect()
  const box = dialog.getBoundingClientRect()
  const visible =
    card &&
    card.width &&
    card.height &&
    card.bottom > 0 &&
    card.right > 0 &&
    card.top < window.innerHeight &&
    card.left < window.innerWidth
  if (!visible || !video?.width || !video.height || video.top < box.top || video.bottom > box.bottom) {
    // Play all, a removed reel item, a missing recording or a scrolled dialog.
    return dialog.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 150,
      direction: closing ? 'reverse' : 'normal',
      fill: 'both',
    })
  }
  const sx = card.width / video.width
  const sy = card.height / video.height
  const left = video.left - box.left
  const top = video.top - box.top
  const x = card.left - box.left - left * sx
  const y = card.top - box.top - top * sy
  const crop = `inset(${top}px ${box.right - video.right}px ${box.bottom - video.bottom}px ${left}px round ${11 / sx}px)`
  // Let the frame travel first, then reveal the surrounding player controls.
  const frames = [
    { transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})`, clipPath: crop },
    { transform: 'translate(0px, 0px) scale(1, 1)', clipPath: 'inset(0px 0px 0px 0px round 20px)' },
  ]
  return dialog.animate(closing ? frames.reverse() : frames, {
    duration: closing ? 270 : 390,
    easing: closing ? 'cubic-bezier(.4, 0, .35, 1)' : 'cubic-bezier(.18, .8, .2, 1)',
    fill: 'both',
  })
}
