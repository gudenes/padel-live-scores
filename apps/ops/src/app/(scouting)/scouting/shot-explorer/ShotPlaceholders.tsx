import s from './explorer.module.css'

// Keep the carousel and card dimensions stable while the next report loads.
// The adjacent live status announces loading once for the whole group.
export default function ShotPlaceholders({ selector = false }: { selector?: boolean }) {
  return (
    <div aria-hidden="true" className={s.placeholders}>
      {selector && <div className={s.selectorPlaceholder} />}
      <div className={s.toolbarPlaceholder} />
      <div className={s.shelf}>
        <div className={s.headingPlaceholder} />
        <div className={s.deck}>
          {[-1, 0, 1].map((position) => (
            <article key={position} data-position={position} className={s.shimmer} />
          ))}
        </div>
      </div>
      {[0, 1].map((row) => (
        <div className={s.shelf} key={row}>
          <div className={s.headingPlaceholder} />
          <div className={s.row}>
            {[0, 1, 2, 3, 4, 5].map((slot) => (
              <div key={slot}>
                <span className={s.image + ' ' + s.shimmer} />
                <div className={s.titlePlaceholder} />
                <div className={s.detailPlaceholder} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
