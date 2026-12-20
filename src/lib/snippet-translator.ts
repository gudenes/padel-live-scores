// Shared by cached snippet translation and the article ingestion jobs.
import { requestNewsText, translationSchema } from './news-openai'

const LOCALE_NAMES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  pt: 'Portuguese',
  it: 'Italian',
  fr: 'French',
}

export type SupportedLocale = keyof typeof LOCALE_NAMES

export function isSupportedLocale(s: string): s is SupportedLocale {
  return s in LOCALE_NAMES
}

export interface TranslateInput {
  /** Source snippet text (max ~500 chars expected). */
  snippet: string
  /** ISO 2-letter source language code from articles.language. */
  sourceLocale: string
  /** Target locale (one of the 5 app locales). */
  targetLocale: SupportedLocale
}

export interface TranslateResult {
  translation: string
  inputTokens: number
  outputTokens: number
}

export async function translateSnippet(
  input: TranslateInput,
  opts: { apiKey?: string } = {},
): Promise<TranslateResult> {
  const targetName = LOCALE_NAMES[input.targetLocale]
  // The system prompt is intentionally short. We're translating ~80 tokens
  // of text — making the system prompt longer would cost more than the
  // translation itself. Padel-jargon hint kept terse so model stays
  // focused on idiomatic output.
  const system = [
    `Translate the user's news snippet into ${targetName}.`,
    'It\'s about professional padel (tennis-like sport). Keep player names, tournament names, and scores exactly as in the source.',
    'Output ONLY the translation. No preamble, no quotes, no commentary.',
  ].join(' ')

  const { text, inputTokens, outputTokens } = await requestNewsText(
    system, input.snippet, 400, undefined, opts.apiKey,
  )
  return { translation: text, inputTokens, outputTokens }
}

// Translate all non-source locales in a single request.
export interface TitleBundleInput {
  title: string
  sourceLocale: string // ISO 2-letter
}

export interface TitleBundleResult {
  /** Map of locale → translated title, omitting the source locale. */
  translations: Partial<Record<SupportedLocale, string>>
  inputTokens: number
  outputTokens: number
}

export async function translateTitleBundle(
  input: TitleBundleInput,
  opts: { apiKey?: string } = {},
): Promise<TitleBundleResult> {
  // Targets = all supported locales except the source. If the source
  // isn't recognised (e.g., articles.language is null) we translate
  // into all 5 to be safe; the UI still falls back to source title for
  // the unknown source language.
  const sourceShort = input.sourceLocale.slice(0, 2).toLowerCase()
  const targets = Object.keys(LOCALE_NAMES).filter(l => l !== sourceShort) as SupportedLocale[]

  const targetList = targets.map(l => `"${l}" (${LOCALE_NAMES[l]})`).join(', ')

  const system = [
    'You translate professional padel news article titles.',
    `Return ONLY a strict JSON object with these exact keys: ${targetList}.`,
    'Each value must be the title translated into that language. Keep player names, tournament names, and scores exactly as in the source.',
    'No preamble, no commentary, no markdown — just the JSON object.',
  ].join(' ')

  const { text, inputTokens, outputTokens } = await requestNewsText(
    system, input.title, 600, translationSchema(targets), opts.apiKey,
  )
  const parsed = JSON.parse(text) as Partial<Record<SupportedLocale, string>>
  // Filter to only supported keys with non-empty string values; this
  // protects against the model adding unexpected keys or returning
  // null/empty values for some locales.
  const translations: Partial<Record<SupportedLocale, string>> = {}
  for (const k of targets) {
    const v = parsed[k]
    if (typeof v === 'string' && v.trim().length > 0) {
      translations[k] = v.trim()
    }
  }

  return { translations, inputTokens, outputTokens }
}
