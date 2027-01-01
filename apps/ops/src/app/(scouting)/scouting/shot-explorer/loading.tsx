import ShotPlaceholders from './ShotPlaceholders'
import s from './explorer.module.css'

export default function Loading() {
  return (
    <div className={s.root}>
      <div className={s.top}>
        <h1>
          Shot Explorer<span>.</span>
        </h1>
        <span className={s.loadingStatus} role="status">
          Loading shots…
        </span>
      </div>
      <ShotPlaceholders selector />
    </div>
  )
}
