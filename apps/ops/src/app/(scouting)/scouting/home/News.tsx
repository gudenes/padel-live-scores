import { useUsage } from '@/components/analytics/AdminAnalytics'
import { Preview } from './Preview'
import { useRef, useState } from 'react'
import { Icon } from '@/components/IconSprite'
import { updates } from './updates'
import css from './home.module.css'

type Update = (typeof updates)[number]
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Example({ item }: { item: Update }) {
  const [mode, setMode] = useState(0)
  return (
    <section className={css.example} aria-label="Illustrative example">
      <div className={css.exampleHead}>
        <span>Example</span>
        <div>
          {item.modes.map((label, i) => (
            <button
              type="button"
              className="ui-btn"
              data-size="sm"
              data-variant={mode === i ? 'primary' : 'ghost'}
              key={label}
              aria-pressed={mode === i}
              onClick={() => setMode(i)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <Preview area={item.area} mode={mode} />
      <div aria-live="polite">
        {item.area === 'Shot Explorer' && (
          <div className={css.rally}>
            {['Serve', 'Return', 'Volley', 'Lob', 'Smash'].map((name, i) => (
              <span
                key={name}
                data-active={!!mode || i === 4}
                style={{ transitionDelay: mode ? i * 55 + 'ms' : '0ms' }}
              >
                <b>{i + 1}</b>
                {name}
              </span>
            ))}
          </div>
        )}
        <p key={mode}>{item.notes[mode]}</p>
      </div>
    </section>
  )
}

export function News() {
  const usage = useUsage()
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  const selected = updates[index]
  return (
    <section className={css.panel}>
      <header>
        <h2>What’s new</h2>
        <Icon id="bell" />
      </header>
      {updates.map((item, i) => (
        <article className={css.update} key={item.date}>
          <div>
            <Icon id={item.icon} />
            {item.area}
            <time dateTime={item.date}>{dateFormat.format(new Date(item.date))}</time>
          </div>
          <Preview area={item.area} />
          <h3>{item.title}</h3>

          <button
            type="button"
            className="ui-btn"
            data-variant="ghost"
            data-size="sm"
            aria-haspopup="dialog"
            aria-label={'Try demo · ' + item.title}
            onClick={(event) => {
              const popup = dialog.current
              if (!popup) return
              const bounds = event.currentTarget.closest('article')!.getBoundingClientRect()
              popup.style.setProperty(
                '--dx',
                (bounds.left + bounds.width / 2 - window.innerWidth / 2) * 0.32 + 'px',
              )
              popup.style.setProperty('--dy', (bounds.top - window.innerHeight / 2) * 0.32 + 'px')
              setIndex(i)
              usage?.('home', 'update_opened')
              popup.showModal()
            }}
          >
            Try demo <span aria-hidden>→</span>
          </button>
        </article>
      ))}
      <dialog
        ref={dialog}
        className={css.popup}
        aria-labelledby="update-heading"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div>
          <div className={css.dialogHead}>
            <Icon id={selected.icon} />
            {selected.area} · {dateFormat.format(new Date(selected.date))}
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Close update"
              onClick={() => dialog.current?.close()}
            >
              ✕
            </button>
          </div>
          <div key={index} className={css.story}>
            <h2 id="update-heading">{selected.title}</h2>
            <p>{selected.explanation}</p>
            <Example item={selected} />
          </div>
          <footer>
            <span>
              {index + 1} of {updates.length}
            </span>
            <button
              className="ui-btn"
              data-variant="ghost"
              data-size="sm"
              onClick={() => setIndex((index + 1) % updates.length)}
            >
              Next update →
            </button>
          </footer>
        </div>
      </dialog>
    </section>
  )
}
