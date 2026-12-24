'use client'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import styles from './coverage-dialog.module.css'

export default function CoverageDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label="Data coverage"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div>
        <div className={styles.top}>
          <h2>Data coverage</h2>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close data coverage">
            Close
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
