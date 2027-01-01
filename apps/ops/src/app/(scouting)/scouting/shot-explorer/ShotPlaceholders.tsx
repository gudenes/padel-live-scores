import s from './explorer.module.css'

// Keep the carousel and card dimensions stable while the next report loads.
// One status for the entire grid, inside the featured card.
export default function ShotPlaceholders({ selector = false }: { selector?: boolean }) {
  return (
    <div className={s.placeholders} data-navigation-loading="true">
      {selector && <div className={s.selectorPlaceholder} />}
      <div className={s.toolbarPlaceholder} />
      <div className={s.shelf}>
        <div className={s.headingPlaceholder} />
        <div className={s.deck}>
          {[-1, 0, 1].map((position) => (
            <article key={position} role="presentation" data-position={position} className={s.shimmer}>
              {position === 0 && (
                <div className={s.loadingStatus} role="status">
                  <svg viewBox="0 0 64 64" aria-hidden="true" fill="none">
                    <circle cx="32" cy="32" r="29" stroke="var(--border-strong)" strokeWidth="3" />
                    <path
                      d="M32 3a29 29 0 0 1 29 29"
                      stroke="var(--lime-text)"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                    <circle cx="32" cy="32" r="20" fill="var(--lime)" stroke="var(--lime-deep)" />
                    <path
                      d="M13 26a16 16 0 0 0 25-13M26 51a16 16 0 0 1 25-13"
                      stroke="var(--lime-ink)"
                      strokeOpacity=".7"
                      strokeWidth="2.5"
                    />
                  </svg>
                  Loading shots…
                </div>
              )}
            </article>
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
