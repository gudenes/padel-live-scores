'use client'

import { useId, useRef } from 'react'
import { Button } from '@/components/ui'
import { qualityThresholds } from '@/lib/scouting/data-quality'
import { Info } from './Icons'
import styles from './coverage-dialog.module.css'

export default function QualityHelp() {
  const guide = useRef<HTMLDialogElement>(null)
  const title = useId()
  const { high, fair } = qualityThresholds
  const close = () => guide.current?.close()

  return (
    <>
      <button type="button" className="rm-help-trigger" aria-haspopup="dialog"
        aria-label="How to read data quality" onClick={() => guide.current?.showModal()}>
        <Info size={15} /> How to read
      </button>
      <dialog ref={guide} className={'rm-help-dialog ' + styles.guide} aria-labelledby={title}
        onCancel={event => {
          event.stopPropagation()
          event.preventDefault()
          close()
        }}
        onClick={event => {
          if (event.target !== event.currentTarget) return
          const box = event.currentTarget.getBoundingClientRect()
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close()
        }}>
        <div className="rm-help-heading">
          <div>
            <small>YOUR VISUAL GUIDE</small>
            <h2 id={title}>Reading data quality</h2>
            <p>The ring shows the overall score. Each bar uses the same scale for its percentage.</p>
          </div>
          <Button type="button" size="sm" variant="ghost" aria-label="Close quality guide" onClick={close}>×</Button>
        </div>
        <section className="rm-help-closeness" aria-label="Quality thresholds">
          <div>
            <p><i style={{ background: 'var(--rd-ok)' }} /><b>Green · High</b><span>{high} and above</span></p>
            <p><i style={{ background: 'var(--rd-gap)' }} /><b>Yellow · Fair</b><span>{fair} to under {high}</span></p>
            <p><i style={{ background: 'var(--rd-bad)' }} /><b>Red · Low</b><span>Below {fair}</span></p>
          </div>
        </section>
        <div className={'rm-help-grid ' + styles.explanation}>
          <section>
            <h3>What counts toward the score?</h3>
            <p><b>Unflagged points</b> have complete play, a timed outcome and no open flags.</p>
            <p><b>Field coverage</b> averages how often each eligible field was filled in.</p>
            <p><b>Sample agreement</b> averages how often independent checks matched the scout on selected plays.</p>
          </section>
          <section>
            <h3>Why can full coverage score below 100?</h3>
            <p>Every shot can have a label and every minute can be checked, even when reviewers disagree on a shot.</p>
            <p>Each of the three bars counts equally. We round the average down.</p>
            <p className={styles.example}><span>Example</span> (100 + 99 + 90) ÷ 3 → <b>96/100</b></p>
          </section>
        </div>
        <footer>
          <span>A gray ring shows field coverage alone when a full score is unavailable.</span>
          <Button type="button" variant="primary" onClick={close}>Got it</Button>
        </footer>
      </dialog>
    </>
  )
}
