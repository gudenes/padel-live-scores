'use client'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import QualityHelp from './QualityHelp'
import styles from './coverage-dialog.module.css'

export default function CoverageDialog({ children, onClose, title = 'Data coverage' }: {
  children: ReactNode
  onClose: () => void
  title?: string
}) {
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
      aria-label={title}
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
          <h2>{title}</h2>
          {title === 'Data quality' && <QualityHelp />}
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={'Close ' + title.toLowerCase()}>
            Close
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
