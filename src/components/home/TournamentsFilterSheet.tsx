'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useSwipeDownToClose } from '@/hooks/useSwipeDownToClose'
import { clearTournamentFilters, type TournamentFilters } from '@/lib/tournament-filters'
import TournamentSelect, { Chevron } from './TournamentSelect'
import styles from './TournamentFilters.module.css'

// ── Regional country groupings ─────────────────────────────────────
//
// Bucketing is opinionated — Turkey lives with Europe (UEFA convention),
// Israel with Middle East (geographic), Mexico with Latin America
// (cultural). Anything not in the maps below falls into "Other".
//
// Region labels are translation keys under home.filterSheet.region.*
// rendered at use site. Country names are resolved per-locale via
// `Intl.DisplayNames` so we don't ship a 5-locale lookup table.

const REGIONS: Array<{ key: string; labelKey: string; codes: string[] }> = [
  {
    key: 'europa',
    labelKey: 'europe',
    codes: ['ES', 'IT', 'PT', 'FR', 'GB', 'DE', 'NL', 'SE', 'FI', 'BE', 'DK', 'CY', 'HR', 'AT', 'CH', 'TR', 'PL', 'CZ', 'RO', 'GR', 'NO', 'IE', 'EE', 'LV', 'LT', 'HU', 'BG', 'SI', 'SK', 'RS', 'AD', 'LU'],
  },
  {
    key: 'latam',
    labelKey: 'latam',
    codes: ['AR', 'MX', 'CL', 'BR', 'EC', 'BO', 'PY', 'UY', 'CO', 'PE', 'PA', 'DO', 'VE'],
  },
  {
    key: 'middle_east',
    labelKey: 'middleEast',
    codes: ['AE', 'QA', 'SA', 'KW', 'IL'],
  },
  {
    key: 'asia_oceania',
    labelKey: 'asiaOceania',
    codes: ['SG', 'HK', 'CN', 'IN', 'PH', 'MY', 'JP', 'AU', 'TH', 'ID', 'KZ', 'NZ', 'KR'],
  },
  {
    key: 'africa',
    labelKey: 'africa',
    codes: ['EG', 'ZA', 'MA', 'TN', 'KE', 'CI', 'NG'],
  },
]

/** Localised country name via the platform's CLDR data. Falls back
 *  to the raw alpha-2 code when the locale doesn't have a name (rare
 *  for major countries, common for very small ones). */
export function getCountryDisplayName(code: string, locale: string): string {
  try {
    const dn = new Intl.DisplayNames(locale, { type: 'region' })
    return dn.of(code) ?? code
  } catch {
    return code
  }
}

// Flag emoji from ISO alpha-2 — same trick used elsewhere in the app.
function flagEmoji(code: string): string {
  if (!code || code.length !== 2) return '🏳'
  const A = 0x1F1E6
  return String.fromCodePoint(A + (code.charCodeAt(0) - 65), A + (code.charCodeAt(1) - 65))
}

function SearchField({ label, placeholder, value, onChange }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void
}) {
  return (
    <label className={styles.field}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="10" cy="10" r="7" />
        <path d="m16 16 5 5" />
      </svg>
      <input type="search" aria-label={label} placeholder={placeholder} value={value}
        onChange={event => onChange(event.target.value)} />
    </label>
  )
}

interface SheetProps {
  context: string
  availableCountries: Set<string>
  pending: TournamentFilters
  pendingCount: number
  onChange: (next: TournamentFilters) => void
  onApply: () => void
  onClose: () => void
}

export default function TournamentsFilterSheet({
  context, availableCountries, pending, pendingCount, onChange, onApply, onClose,
}: SheetProps) {
  const t = useTranslations('home.filterSheet')
  const common = useTranslations('common')
  const locale = useLocale()
  const [search, setSearch] = useState('')
  const [initialSelection] = useState(pending.countries)
  const dialog = useRef<HTMLDialogElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const swipe = useSwipeDownToClose({ onClose, scrollRef })

  useEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    return () => sheet.close()
  }, [])

  const countries = useMemo(() => {
    const assigned = new Set(REGIONS.flatMap(region => region.codes))
    const other = [...availableCountries].filter(code => !assigned.has(code))
    return [...REGIONS, { key: 'other', labelKey: 'other', codes: other }].map(region => ({
      ...region,
      countries: region.codes.filter(code => availableCountries.has(code))
        .map(code => ({ code, name: getCountryDisplayName(code, locale) })),
    })).filter(region => region.countries.length)
  }, [availableCountries, locale])

  const query = search.trim().toLocaleLowerCase(locale)
  const regions = countries.map(region => {
    const label = t(`region.${region.labelKey}`)
    const matches = !query || label.toLocaleLowerCase(locale).includes(query)
      ? region.countries
      : region.countries.filter(({ code, name }) =>
          code.toLowerCase().includes(query) || name.toLocaleLowerCase(locale).includes(query))
    return { ...region, label, matches }
  }).filter(region => region.matches.length)

  function toggleCountry(code: string) {
    const next = new Set(pending.countries)
    if (next.has(code)) next.delete(code)
    else next.add(code)
    onChange({ ...pending, countries: next })
  }

  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-label={t('title')}
      onCancel={onClose}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) onClose()
      }}
      {...swipe.bind}
      style={swipe.style}
    >
      <div className={styles.handle} />
      <div className={styles.sheetHead}>
        <div>
          <h2>{t('title')}</h2>
          <span className={styles.context}>{context}</span>
        </div>
        <button type="button" className="pn-press shape-chunky-tilted intent-neutral size-sm icon-only"
          onClick={onClose} aria-label={common('close')}>
          <span className="pn-press-skirt" />
          <span className="pn-press-face" aria-hidden="true">✕</span>
        </button>
      </div>
      <div ref={scrollRef} className={styles.body}>
        <fieldset>
          <legend>{t('searchEvent')}</legend>
          <SearchField label={t('searchEvent')} placeholder={t('searchEventPlaceholder')}
            value={pending.eventName} onChange={eventName => onChange({ ...pending, eventName })} />
        </fieldset>
        <fieldset>
          <legend>{t('when')}</legend>
          <TournamentSelect<TournamentFilters['when']>
            label={t('when')}
            value={pending.when}
            onChange={when => onChange({ ...pending, when })}
            options={[
              { value: 'all', label: t('whenAll') },
              { value: 'this_month', label: t('whenThisMonth') },
              { value: 'next_30', label: t('whenNext30') },
              { value: 'next_90', label: t('whenNext90') },
            ]}
          />
        </fieldset>
        <fieldset>
          <legend>{t('status')}</legend>
          <div className={styles.choices}>
            {([['live', 'statusLive'], ['upcoming', 'statusUpcoming'], ['completed', 'statusCompleted']] as const)
              .map(([key, label]) => (
                <label key={key} className={styles.choice}>
                  <input type="checkbox" checked={pending.estado[key]}
                    onChange={event => onChange({
                      ...pending, estado: { ...pending.estado, [key]: event.target.checked },
                    })} />
                  {t(label)}
                </label>
              ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('country')}{pending.countries.size > 0 && ` · ${pending.countries.size}`}</legend>
          <SearchField label={t('searchCountry')} placeholder={t('searchCountry')} value={search} onChange={setSearch} />
          {regions.length === 0 && (
            <p className={styles.empty}>{query ? t('noCountryMatchSearch') : t('noCountriesInFilter')}</p>
          )}
          {regions.map(({ key, label, matches }) => {
            const selected = matches.filter(({ code }) => pending.countries.has(code)).length
            return (
              <details key={key} className={styles.region} open={!!query || matches.some(({ code }) => initialSelection.has(code))}>
                <summary>
                  {label}
                  <small>{selected > 0 && `${selected} / `}{t('countriesCount', { count: matches.length })}</small>
                  <Chevron />
                </summary>
                <div className={styles.countries}>
                  {matches.map(({ code, name }) => (
                    <label className={styles.choice} key={code}>
                      <input type="checkbox" checked={pending.countries.has(code)} onChange={() => toggleCountry(code)} />
                      <span aria-hidden="true">{flagEmoji(code)}</span>{name}
                    </label>
                  ))}
                </div>
              </details>
            )
          })}
        </fieldset>
      </div>
      <div className={styles.footer}>
        <button type="button" className="pn-press shape-chunky-tilted intent-neutral size-sm"
          onClick={() => { setSearch(''); onChange(clearTournamentFilters(pending)) }}>
          <span className="pn-press-skirt" />
          <span className="pn-press-face">{common('clear')}</span>
        </button>
        <button type="button" className="pn-press shape-chunky-tilted intent-primary size-md" onClick={onApply}>
          <span className="pn-press-skirt" />
          <span className="pn-press-face" aria-live="polite">{t('applyWithCount', { count: pendingCount })}</span>
        </button>
      </div>
    </dialog>
  )
}
