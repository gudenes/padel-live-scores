import { flushSync } from 'react-dom'

// The profile request finishes before the transition starts. Never freeze the page on a network wait.
export async function revealProfile(id: string, commit: () => void, signal: AbortSignal) {
  const preview = document.querySelector<HTMLElement>('[data-player-preview]')
  const show = () => {
    if (signal.aborted) return
    flushSync(commit)
    document.querySelector('main.main')?.scrollTo({ top: 0, behavior: 'instant' })
    document.getElementById('player-overview')?.focus({ preventScroll: true })
  }
  if (
    !preview ||
    preview.dataset.playerPreview !== id ||
    !document.startViewTransition ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    show()
    return
  }
  const avatar = preview.querySelector<HTMLElement>('[data-profile-avatar]')
  if (avatar) avatar.style.viewTransitionName = 'player-portrait'
  const transition = document.startViewTransition(() => {
    show()
    if (signal.aborted) return
    const target = document.querySelector<HTMLElement>('#player-overview [data-profile-avatar]')
    if (target && avatar) target.style.viewTransitionName = 'player-portrait'
  })
  const clean = () => {
    if (avatar) avatar.style.viewTransitionName = ''
    const target = document.querySelector<HTMLElement>('#player-overview [data-profile-avatar]')
    if (target) target.style.viewTransitionName = ''
  }
  void transition.finished.then(clean, clean)
  await transition.updateCallbackDone
}
