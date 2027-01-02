import { useEffect, useRef, useState } from 'react'
import { fps, footageEnd, reelEnd, type Edit, type Assets } from './reel-model'
import { remainingFrames, sourceFrame } from './reel-quiz'
import { paint, type Graphics } from './reel-render'

// Position is on the exported timeline. Only the match video clock stops during the quiz.
export function useReelPreview(edit: Edit, data: Assets, images: Graphics, hit: number, fail: (message: string) => void) {
  const { from, to, quiz } = edit
  const cut = footageEnd(edit)
  const end = reelEnd(edit)
  const [frame, setFrame] = useState(hit)
  const [playing, setPlaying] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const source = useRef<HTMLVideoElement>(null)
  const position = useRef(hit)
  const running = useRef(false)
  const poster = useRef(true)
  const animation = useRef(0)
  const freezeClock = useRef<number | null>(null)
  const repaint = useRef<() => void>(() => {})
  function pause() {
    running.current = false
    cancelAnimationFrame(animation.current)
    freezeClock.current = null
    source.current?.pause()
    setPlaying(false)
  }
  function seek(f: number, preview = false) {
    pause()
    poster.current = preview
    position.current = f
    setFrame(f)
    const el = source.current!
    if (el.readyState >= 1) el.currentTime = Math.min(to - 1, sourceFrame(f, quiz)) / fps
  }
  useEffect(() => {
    const el = source.current!
    const ctx = canvas.current!.getContext('2d', { alpha: false })!
    function draw() {
      if (el.seeking || el.readyState < 2) return
      const pos = position.current
      paint(ctx, (...args) => ctx.drawImage(el, ...args), sourceFrame(pos, quiz), data, images,
        edit, quiz ? remainingFrames(pos, quiz) : 0)
      setFrame(pos)
    }
    // Match the backing pixels to the physical preview size. A second CSS
    // rescale on the full export canvas can soften small type on phones.
    const preview = ctx.canvas
    function resize() {
      const box = preview.getBoundingClientRect()
      if (!box.width || !box.height) return
      const w = Math.min(1080, Math.round(box.width * window.devicePixelRatio))
      const h = Math.min(1920, Math.round(box.height * window.devicePixelRatio))
      if (preview.width === w && preview.height === h) return
      preview.width = w
      preview.height = h
      ctx.setTransform(w / 1080, 0, 0, h / 1920, 0, 0)
      draw()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(preview)
    resize()
    repaint.current = draw
    el.addEventListener('seeked', draw)
    draw()
    return () => {
      observer.disconnect()
      el.removeEventListener('seeked', draw)
      cancelAnimationFrame(animation.current)
      running.current = false
      el.pause()
    }
  }, [data, images, edit, quiz])
  function playAnswer() {
    if (!quiz) return
    seek(Math.max(quiz.freeze, quiz.contact - 12) + quiz.hold)
    play(Math.min(to - 1, quiz.contact + 90))
  }
  function playEnding() {
    if (!edit.outro) return
    seek(Math.max(from + (quiz?.hold ?? 0), cut - 21))
    play()
  }
  function toggle() { play() }
  function play(stopAt?: number) {
    if (running.current) return pause()
    const el = source.current!
    if (poster.current || position.current >= end - 1) seek(from)
    running.current = true
    setPlaying(true)
    function playVideo() {
      void el.play().catch(e => {
        if (running.current && e.name !== 'AbortError') {
          pause()
          fail('Could not start the preview. Please try again.')
        }
      })
    }
    let outroClock: number | null = null
    function tick(now: number) {
      if (!running.current) return
      if (!el.seeking && el.readyState >= 2) {
        const videoFrame = Math.max(from, Math.floor(el.currentTime * fps + 0.0001))
        if (stopAt != null && videoFrame >= stopAt) {
          seek(stopAt + (quiz?.hold ?? 0), true)
          return
        }
        if (edit.outro && (position.current >= cut || videoFrame >= to - 1 || el.ended)) {
          // Decode only the last in-trim picture. Drive the rest with the
          // animation clock, including when resuming from a scrubbed outro.
          if (position.current < cut) {
            el.pause()
            el.currentTime = (to - 1) / fps
            position.current = cut - 1
          }
          outroClock ??= now - (position.current - cut) * 1000 / fps
          position.current = Math.max(cut, cut + Math.floor((now - outroClock) * fps / 1000))
          if (position.current >= end - 1) {
            seek(end - 1)
            return
          }
        } else if (quiz && position.current < quiz.freeze + quiz.hold && (position.current >= quiz.freeze || videoFrame >= quiz.freeze)) {
          if (position.current < quiz.freeze) {
            el.pause()
            el.currentTime = quiz.freeze / fps
            position.current = quiz.freeze
          } else {
            freezeClock.current ??= now - (position.current - quiz.freeze) * 1000 / fps
            const elapsed = Math.floor((now - freezeClock.current) * fps / 1000)
            position.current = quiz.freeze + Math.min(elapsed, quiz.hold)
            if (elapsed >= quiz.hold) {
              freezeClock.current = null
              playVideo()
            }
          }
        } else if (videoFrame >= to - 1 || el.ended) {
          seek(end - 1)
          return
        } else {
          position.current = videoFrame + (quiz && videoFrame >= quiz.freeze ? quiz.hold : 0)
        }
        repaint.current()
      }
      animation.current = requestAnimationFrame(tick)
    }
    if (position.current < cut && (!quiz || !remainingFrames(position.current, quiz))) playVideo()
    animation.current = requestAnimationFrame(tick)
  }
  return { canvas, source, frame, end, playing, pause, toggle, playAnswer, playEnding, seek, position }
}
