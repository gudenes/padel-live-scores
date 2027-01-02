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
            <p><b>Data Quality v2</b> gives equal weight to sequence coverage, field coverage and sample agreement. The final score rounds down.</p>
            <p>A full sequence earns one point. If only a service contact is missing, nine supported contacts earn 9/10. Other gaps earn zero. Divide the sum by all points, including confirmed score gaps.</p>
            <p><b>Complete points</b> have complete play, a timed outcome and no open flags. Accepted calls count normally.</p>
            <p><b>Field coverage</b> averages the percentage captured for each applicable field.</p>
            <p><b>Sample agreement</b> averages how often independent checks matched the scout on selected plays.</p>
            <p><b>Verified agreement</b> also credits each disputed field resolved with signed video evidence. The sample size stays fixed. The original blind results remain visible, and unresolved differences earn no credit.</p>
          </section>
          <section>
            <h3>How do gaps affect the score?</h3>
            <p>An obscured serve reduces point completeness and observed serve direction coverage. The outcome still counts.</p>
            <p>Each bar counts equally. We average the unrounded values and round down once. The result measures data quality, not accuracy.</p>
            <p className={styles.example}><span>Example</span> (97.7 + 93.9 + 84.9) ÷ 3 → <b>92/100</b></p>
          </section>
        </div>
        <footer>
          <span>Gray shows coverage alone when point records or independent checks cannot be verified.</span>
          <Button type="button" variant="primary" onClick={close}>Got it</Button>
        </footer>
      </dialog>
    </>
  )
}
