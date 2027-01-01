import ShotPlaceholders from './ShotPlaceholders'
import s from './explorer.module.css'

export default function Loading() {
  return (
    <div className={s.root}>
      <div className={s.top}>
        <h1>
          Shot Explorer<span>.</span>
        </h1>
      </div>
      <ShotPlaceholders selector />
    </div>
  )
}
