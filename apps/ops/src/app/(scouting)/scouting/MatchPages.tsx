import Link from 'next/link'
import { catalogUrl, MATCH_PAGE_SIZE, type CatalogFilters } from '@/lib/scouting/match-catalog'
import NavigationProgress from './NavigationProgress'
import css from './matches.module.css'

const number = new Intl.NumberFormat('en-GB')
export default function MatchPages({
  filters,
  total,
  bottom = false,
}: {
  filters: CatalogFilters
  total: number
  bottom?: boolean
}) {
  const page = filters.page
  const last = Math.ceil(total / MATCH_PAGE_SIZE)
  const start = (page - 1) * MATCH_PAGE_SIZE + 1
  const end = Math.min(page * MATCH_PAGE_SIZE, total)
  function jump(n: number, content: string, label: string) {
    if (n < 1 || n > last)
      return (
        <button className="ui-btn" data-size="sm" disabled aria-label={label}>
          {content}
        </button>
      )
    return (
      <Link
        className="ui-btn"
        prefetch={false}
        aria-label={label}
        data-size="sm"
        href={catalogUrl(filters, { page: n })}
      >
        {content}
        <NavigationProgress />
      </Link>
    )
  }
  return (
    <div className={css.resultsBar} data-bottom={bottom}>
      <p role="status" aria-atomic="true">
        {last > 1 && (
          <>
            {number.format(start)}–{number.format(end)} of{' '}
          </>
        )}
        <strong>
          {number.format(total)} {total === 1 ? 'match' : 'matches'}
        </strong>
      </p>
      {last > 1 && (
        <nav aria-label={bottom ? 'Match pages below results' : 'Match pages'}>
          {page > 2 && <span className={css.edge}>{jump(1, '«', 'First page')}</span>}
          {jump(page - 1, '‹', 'Previous page')}
          <span className={css.counter}>
            Page <b>{page}</b> of <b>{number.format(last)}</b>
          </span>
          {jump(page + 1, '›', 'Next page')}
          {page < last - 1 && <span className={css.edge}>{jump(last, '»', 'Last page')}</span>}
        </nav>
      )}
    </div>
  )
}
