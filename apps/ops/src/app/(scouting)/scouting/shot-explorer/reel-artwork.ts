import { fps, type Edit, type Framing } from './reel-model'
import { answerFrames, answerMotion, type Quiz } from './reel-quiz'
import { recent, type Hit } from './reel-tactics'

const font = 'NachosInter, Arial, sans-serif'
export const ink = '#0b100f'
const lime = '#c9f43b'
const coral = '#ff8a7a'
const white = '#f9fbf6'
const divider = 1221

// Follow the processed ball path at the original portrait magnification. Neither
// the clock nor the score affects the camera, including on the held frame.
export function reelCamera(center: number, framing: Framing, hasOverlay = true) {
  const scale = framing === 'full' ? 1080 / 1920 : framing === 'wider' ? .9 : 1660 / 1080
  const width = 1920 * scale, height = 1080 * scale
  const left = Math.min(0, Math.max(1080 - width, 540 - center * scale))
  const top = framing === 'follow' ? 216 : ((hasOverlay ? divider + 249 : 1920) - height) / 2
  return { left, top, width, height, scale }
}

function quizTick(quiz: Quiz, frame: number) {
  const age = frame - quiz.contact
  if (frame < quiz.freeze) return -2
  if (age < 0) return -1
  if (age >= 24 && age < answerFrames - 12) return 24
  return Math.min(age, answerFrames)
}

// Supersample type and fine strokes without enlarging the decoded video.
// Reuse static artwork across frames, including the settled answer.
type BrandImages = { logo: HTMLImageElement; wordmark: HTMLImageElement }
type Artwork = { surface: CanvasRenderingContext2D; edit?: Edit; tick?: number; remaining?: number; footer?: number }
const artwork = new WeakMap<CanvasRenderingContext2D, Artwork>()
export function paintArtwork(ctx: CanvasRenderingContext2D, edit: Edit, frame: number, remaining: number,
  brand: BrandImages, outroAge: number) {
  const quiz = edit.quiz
  const w = 2 * ctx.canvas.width, h = 2 * ctx.canvas.height
  let layer = artwork.get(ctx)
  if (!layer || layer.surface.canvas.width !== w || layer.surface.canvas.height !== h) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const surface = canvas.getContext('2d')!
    surface.scale(w / 1080, h / 1920)
    layer = { surface }
    artwork.set(ctx, layer)
  }
  const hits = edit.sequence ? recent(edit.sequence, frame) : []
  const tick = quiz ? quizTick(quiz, frame) : hits.at(-1)?.frame
  const footer = edit.outro ? Math.max(-1, Math.min(16, outroAge)) : -1
  const { surface } = layer
  if (layer.edit !== edit || layer.tick !== tick || layer.remaining !== remaining || layer.footer !== footer) {
    surface.clearRect(0, 0, 1080, 1920)
    drawArtwork(surface, edit, frame, remaining, hits, brand, footer)
    Object.assign(layer, { edit, tick, remaining, footer })
  }
  // Skip the transparent court. Align both bands to whole destination pixels.
  const top = 2 * Math.ceil(h * 252 / 3840)
  const bottom = 2 * Math.floor(h * 1080 / 3840)
  ctx.drawImage(surface.canvas, 0, 0, w, top, 0, 0, 1080, top * 1920 / h)
  ctx.drawImage(surface.canvas, 0, bottom, w, h - bottom, 0, bottom * 1920 / h, 1080, (h - bottom) * 1920 / h)
}

function drawArtwork(ctx: CanvasRenderingContext2D, edit: Edit, frame: number, remaining: number, hits: Hit[],
  brand: BrandImages, footer: number) {
  const { quiz, framing, to, event } = edit
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fontKerning = 'normal'
  ctx.textRendering = 'geometricPrecision'
  function label(value: string, x: number, y: number, size: number, color: string, width: number, weight = 760, spacing = 0) {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px ' + font
    ctx.letterSpacing = spacing + 'px'
    const measured = ctx.measureText(value).width
    if (measured > width) {
      const ratio = width / measured
      ctx.font = weight + ' ' + (size * ratio) + 'px ' + font
      ctx.letterSpacing = (spacing * ratio) + 'px'
    }
    ctx.fillText(value, x, y)
    ctx.letterSpacing = '0px'
  }
  function disk(x: number, y: number, r: number, color: string) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.fillStyle = ink
  const vertical = framing === 'follow'
  ctx.fillRect(0, 0, 1080, vertical ? 216 : 249)
  // Reserve the bottom of the picture only when there is copy to show.
  const { lift, mark } = outroMotion(footer)
  const panel = !quiz && !edit.sequence ? 1790 - 312 * lift :
    !vertical ? divider : remaining ? 1300 : 1512 - 166 * lift
  const fade = ctx.createLinearGradient(0, panel - 82, 0, panel + 72)
  fade.addColorStop(0, ink + '00')
  fade.addColorStop(1, ink)
  ctx.fillStyle = fade
  ctx.fillRect(0, panel - 82, 1080, 1920 - panel + 82)
  if (edit.header === 'tournament' && event) {
    const parts = event.subtitle.toUpperCase().split('  ·  ')
    ctx.font = '740 38px ' + font
    ctx.letterSpacing = '1px'
    const widths = parts.map(p => ctx.measureText(p).width)
    const span = widths.reduce((a, b) => a + b, 0) + (parts.length - 1) * 70
    ctx.save()
    ctx.translate(540, event.title ? 82 : 123)
    const fit = Math.min(1, 900 / Math.max(1, span))
    ctx.scale(fit, fit)
    let x = -span / 2
    parts.forEach((p, i) => {
      if (i) disk(x - 35, 0, 7, coral)
      label(p, x + widths[i] / 2, 0, 38, lime, widths[i] + 1, 740, 1)
      x += widths[i] + 70
    })
    ctx.restore()
    ctx.letterSpacing = '0px'
    ctx.save()
    ctx.translate(540, event.subtitle ? 156 : 126)
    ctx.transform(1, 0, -.12, 1, 0, 0)
    label(event.title, 0, 0, 69, white, 946, 790, -1.2)
    ctx.restore()
  }
  // Keep the footer in the same supersampled layer as the quiz and header.
  // Never draw branding or a dimming wash over the center of the video.
  if (edit.outro && mark > 0) {
    const { handle, message, logo: hasLogo } = edit.outro
    const { logo, wordmark } = brand
    ctx.save()
    ctx.translate(540, 1580 + (1 - mark) * 28)
    ctx.globalAlpha = mark
    if (handle) {
      const size = hasLogo ? 49 : 61
      const logoWidth = hasLogo ? 355 : 0
      const gap = hasLogo ? 22 : 0
      ctx.font = '790 ' + size + 'px ' + font
      const textWidth = Math.min(868 - logoWidth - gap, ctx.measureText(handle).width)
      if (hasLogo) {
        const height = logoWidth * logo.naturalHeight / logo.naturalWidth
        ctx.drawImage(logo, -(textWidth + gap + logoWidth) / 2, -height / 2, logoWidth, height)
      }
      label(handle, (logoWidth + gap) / 2, -2, size, lime, textWidth, 790)
    } else if (hasLogo) {
      const width = 564
      const height = width * wordmark.naturalHeight / wordmark.naturalWidth
      ctx.drawImage(wordmark, -width / 2, -height / 2, width, height)
    }
    label(message, 0, 89, 46, white, 888, 640, -.5)
    ctx.restore()
  }
  if (!quiz) {
    // A continuous strip follows the rally. The newest contact is on the
    // right, with a coral marker and lime rule above the player name.
    const y = vertical ? 1496 - 166 * lift : 1302
    const width = 300
    hits.forEach(({ player, label: shot }, i) => {
      const current = i === hits.length - 1
      const x = 540 + (i - (hits.length - 1) / 2) * width
      ctx.fillStyle = current ? lime : '#58645f'
      ctx.fillRect(x - 145, y, 290, 5)
      if (current) disk(x, y + 2, 10, coral)
      label(player.toUpperCase(), x, y + 55, 33, current ? lime : '#b6c1bb', 269, 720, 1)
      label(shot, x, y + 112, 48, current ? white : '#dfe6e2', 272, 750, -.6)
    })
    ctx.restore()
    return
  }
  ctx.translate(0, panel - divider)
  if (remaining || !vertical) {
    ctx.save()
    if (!remaining) ctx.globalAlpha = 1 - lift
    ctx.fillStyle = lime
    ctx.fillRect(0, divider - 3, 1015, 7)
    ctx.fillStyle = coral
    ctx.fillRect(1015, divider - 3, 65, 7)
    ctx.restore()
  }
  if (remaining > 0) {
    disk(540, divider, 103, ink)
    ctx.lineWidth = 12
    ctx.lineCap = 'round'
    for (const [part, color] of [[1, '#303634'], [remaining / quiz.hold, remaining <= fps ? coral : lime]] as const) {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.arc(540, divider, 81, -Math.PI / 2, Math.PI * (part * 2 - .5))
      ctx.stroke()
    }
    label(String(Math.ceil(remaining / fps)), 540, divider + 4, 96, white, 140)
    const binary = quiz.choices.length === 2
    if (binary) label(quiz.pressure?.label.toUpperCase() ?? (quiz.named ? (quiz.language === 'es' ? 'DEFENSA DEL REMATE' : 'SMASH DEFENSE') : quiz.player.toUpperCase()), 540, 1356, 36, coral, 845, 720, 1.6)
    label(quiz.question, 540, binary ? 1419 : 1380, 74, white, 920, 760, -1.25)
    quiz.choices.forEach((choice, i) => {
      const col = binary ? 318 + 444 * i : 238 + 302 * i
      const limit = binary ? 404 : 272
      if (i) {
        ctx.fillStyle = '#373c39'
        ctx.fillRect(col - (binary ? 222 : 152), 1464, 2, 106)
      }
      label('ABC'[i], col, 1488, 41, lime, 100)
      ctx.font = '670 50px ' + font
      const words = choice.split(' ')
      if (quiz.pressure) {
        label(choice, col, 1550, 45, white, limit, 690, -.6)
      } else if (ctx.measureText(choice).width > limit * 1.1 && words.length > 1) {
        const last = words.pop()!
        label(words.join(' '), col, 1539, 43, white, limit, 670)
        label(last, col, 1587, 43, white, limit, 670)
      } else label(choice, col, 1550, 50, white, limit, 670)
    })
  } else if (frame >= quiz.freeze && answerMotion(frame - quiz.contact, to - quiz.contact).fade > 0) {
    // All coordinates here are in portrait space. Keep the options below
    // the live court, then bring the winning letter into the middle.
    ctx.translate(0, divider - panel)
    const age = frame - quiz.contact
    const motion = answerMotion(age, to - quiz.contact)
    const { ring, lock, pulse, fade } = motion
    const y = vertical ? 1504 - 166 * lift : 1390 - 114 * lift
    const count = quiz.choices.length
    const column = (i: number) => count === 2 ? 318 + 444 * i : 238 + 302 * i
    const turn = 2 * Math.PI
    ctx.lineCap = 'round'
    function arc(x: number, cy: number, r: number, width: number, color: string, part = 1) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(x, cy, r, -Math.PI / 2, turn * part - Math.PI / 2)
      ctx.stroke()
    }
    // A held frame and a resumed frame have the same source time. Only
    // the latter reaches this branch. Before contact every option is equal.
    const option = (i: number, selected: boolean) => {
      const col = column(i)
      const move = selected ? lock : 0
      const x = col + (540 - col) * move
      const cy = y - (vertical ? 96 : 56) * move
      const radius = 54 + move * 47 + (selected ? 12 * pulse : 0)
      ctx.globalAlpha = fade * (selected ? 1 : 1 - motion.dim)
      if (!ctx.globalAlpha) return
      if (selected && lock > 0) {
        ctx.save()
        ctx.globalAlpha *= lock
        for (const dir of [-1, 1]) {
          ctx.save()
          ctx.translate(540, cy)
          ctx.scale(dir, 1)
          const line = ctx.createLinearGradient(120, 0, 508, 0)
          line.addColorStop(0, lime)
          line.addColorStop(1, lime + '00')
          ctx.fillStyle = line
          ctx.fillRect(122, -3, 380 * lock, 6)
          disk(134 + 292 * lock, 0, 6, coral)
          ctx.restore()
        }
        ctx.globalAlpha *= motion.rippleOpacity
        arc(x, cy, radius + 12 + motion.ripple * 57, 5, lime)
        ctx.restore()
      }
      disk(x, cy, radius + 8, ink)
      arc(x, cy, radius, 5, '#495250')
      if (selected && ring > 0) {
        const angle = turn * ring - Math.PI / 2
        arc(x, cy, radius, 9 + lock * 2, lime, ring)
        if (ring < 1) disk(x + radius * Math.cos(angle), cy + radius * Math.sin(angle), 11, coral)
        if (lock > 0) disk(x, cy, (radius - 12) * lock, lime)
      }
      label('ABC'[i], x, cy + 3, 68 + move * 58 + (selected ? 12 * pulse : 0),
        move > .52 ? ink : white, radius * 1.5, 880)
      const textY = y + 108 + (vertical ? 18 : 74) * move
      if (selected && quiz.player && move > 0) {
        ctx.save()
        ctx.globalAlpha *= move
        label((quiz.pressure?.result ?? quiz.player).toUpperCase(), 540, textY - 74, 42, coral, 828, 740, 1.6)
        ctx.restore()
      }
      const width = count === 2 ? 402 : 278
      label(quiz.choices[i], x, textY, 48 + 48 * move,
        white, width + (864 - width) * move, selected && move > .5 ? 790 : 680, -move)
    }
    // Draw the selected letter last only once the answer is known.
    for (let i = 0; i < count; i++) if (age < 0 || i !== quiz.correct) option(i, false)
    if (age >= 0) option(quiz.correct, true)
  }
  ctx.restore()
}

// The outro clock starts only after the last source frame and the quiz hold.
export function outroMotion(age: number) {
  const ease = (start: number, length: number) => {
    const t = Math.max(0, Math.min(1, (age + 1 - start) / length))
    return t * t * (3 - 2 * t)
  }
  return { lift: ease(0, 12), mark: ease(6, 11) }
}
