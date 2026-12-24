'use client'
import { useRef, type RefObject, type PointerEvent, type KeyboardEvent } from 'react'
import { defaultCamera, type Camera } from './court-density'

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v))
export function moveCamera(camera: Camera, pan: boolean, dx: number, dy: number): Camera {
  return pan
    ? { ...camera, x: clamp(camera.x + dx, 0.41), y: clamp(camera.y + dy, 0.41) }
    : { ...camera, angle: camera.angle + dx * 5, pitch: Math.min(0.9, Math.max(0.16, camera.pitch + dy)) }
}

export type CameraRef = RefObject<Camera>

type Interaction = {
  sharedCamera?: CameraRef
  clearHover: () => void
  onReset: () => void
  onMove?: (x: number, y: number) => void
  onTap: (target: EventTarget, x: number, y: number) => void
}
export function useCourtView({ sharedCamera, clearHover, onReset, onMove, onTap }: Interaction) {
  const localCamera = useRef(defaultCamera)
  const camera = sharedCamera ?? localCamera
  const invalidateRef = useRef<(() => void) | null>(null)
  function change(c: Camera) {
    camera.current = c
    invalidateRef.current?.()
  }
  const drag = useRef<{
    x: number
    y: number
    id: number
    camera: Camera
    pan: boolean
    moved: boolean
    target: EventTarget
  } | null>(null)
  const reset = () => {
    change(defaultCamera)
    onReset()
    clearHover()
  }
  const changeZoom = (amount: number) =>
    change({ ...camera.current, zoom: Math.max(0.6, Math.min(2, camera.current.zoom + amount)) })
  return {
    camera,
    invalidateRef,
    controls: { changeZoom, reset },
    handlers: {
      onKeyDown(e: KeyboardEvent<Element>) {
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
          change(moveCamera(camera.current, e.shiftKey, dx * 0.035, dy * 0.045))
          clearHover()
        }
        if (e.key === '+' || e.key === '=') changeZoom(0.15)
        if (e.key === '-') changeZoom(-0.15)
        if (e.key === 'Escape' || e.key === 'Home') reset()
      },
      onPointerDown(e: PointerEvent<Element>) {
        if (drag.current || e.button !== 0) return
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          camera: camera.current,
          pan: e.shiftKey,
          moved: false,
          target: e.target,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove(e: PointerEvent<Element>) {
        const d = drag.current
        if (!d) {
          if (e.pointerType !== 'touch') onMove?.(e.clientX, e.clientY)
          return
        }
        if (d.id !== e.pointerId) return
        const dx = e.clientX - d.x,
          dy = e.clientY - d.y
        if (Math.hypot(dx, dy) > 3) d.moved = true
        if (d.moved) {
          clearHover()
          change(
            moveCamera(d.camera, d.pan, dx / e.currentTarget.clientWidth, dy / e.currentTarget.clientHeight),
          )
        }
      },
      onPointerUp(e: PointerEvent<Element>) {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        if (!d.moved) {
          onTap(d.target, e.clientX, e.clientY)
          clearHover()
        }
        drag.current = null
      },
      onLostPointerCapture(e: PointerEvent<Element>) {
        if (drag.current?.id === e.pointerId) drag.current = null
      },
      onPointerLeave: clearHover,
    },
  }
}

export function CourtZoom({ changeZoom, reset }: ReturnType<typeof useCourtView>['controls']) {
  return (
    <div className="cs-zoom">
      <button
        className="ui-btn"
        type="button"
        data-size="sm"
        data-variant="default"
        aria-label="Zoom out"
        onClick={() => changeZoom(-0.15)}
      >
        −
      </button>
      <button
        className="ui-btn"
        type="button"
        data-size="sm"
        data-variant="default"
        aria-label="Zoom in"
        onClick={() => changeZoom(0.15)}
      >
        +
      </button>
      <button
        className="ui-btn"
        type="button"
        data-size="sm"
        data-variant="default"
        aria-label="Reset view"
        onClick={reset}
      >
        Reset
      </button>
    </div>
  )
}

export function courtContext(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}
