'use client'

import { AwardPopup } from '../(app)/play/_components/WeeklyAward'
import type { WeeklyAwardView } from '@/lib/play-weekly-award'
import styles from './preview.module.css'

export default function CelebrationPreview({ award }: { award: WeeklyAwardView }) {
  return <main className={styles.page}>
    <div className={styles.controls}>
      <div><p className={styles.label}>LOCAL CELEBRATION PREVIEW</p><p className={styles.note}>Confirmed winner and prize · {award.winnerName}</p></div>
    </div>
    <AwardPopup award={award} viewerKey="design-preview:once-v1" />
  </main>
}
