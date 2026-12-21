import {
  useRef,
  useEffect,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react'
import { Icon } from '@/components/IconSprite'
export const api = '/api/internal/shot-library'
export async function request<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...options })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw Error(data?.error || 'Could not reach the library. Reload and retry.')
  return data
}
export function Button({
  icon,
  active,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: string
  active?: boolean
}) {
  return (
    <button
      type="button"
      className="ui-btn"
      aria-pressed={active}
      data-variant={active ? 'primary' : undefined}
      {...rest}
    >
      {icon && <Icon id={icon} />}
      {children}
    </button>
  )
}
export function Select<T extends string>({
  label,
  value,
  choices,
  set,
}: {
  label: string
  value: T
  choices: readonly T[]
  set: (v: T) => void
}) {
  return (
    <select
      className="ui-select"
      aria-label={label}
      value={value}
      onChange={(e) => set(e.target.value as T)}
    >
      {choices.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  )
}
export function Modal({
  title,
  children,
  close,
  busy,
}: {
  title: string
  children: ReactNode
  close: () => void
  busy: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className="sl-dialog"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="sl-row sl-top">
        <h2>{title}</h2>
        <Button disabled={busy} onClick={close}>
          Close
        </Button>
      </div>
      {children}
    </dialog>
  )
}
