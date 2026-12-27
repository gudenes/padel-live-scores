import { listingUrl, setupPath } from '@/lib/mcp/channel'
export const metadata = { title: 'About Padel Labs for ChatGPT' }
export const dynamic = 'force-dynamic'
export default function About() {
  const listing = listingUrl()
  return (
    <>
      <h2>Padel Labs for ChatGPT</h2>
      <p>
        Ask a question in ChatGPT and get tournament counts by tour, with the date our reviewed data covers.
        Try this first.
      </p>
      <blockquote>Compare Gemma Triay and Delfina Brea by tournament starts in 2026.</blockquote>
      <p>
        Player totals and comparisons need no Padel Labs account. With an invitation you can also list a
        player’s events or count how many players reached a given number of starts.
      </p>
      {listing ? (
        <a className="ui-btn" data-variant="primary" href={listing}>
          Open in ChatGPT ↗
        </a>
      ) : (
        <a className="ui-btn" data-variant="primary" href={setupPath}>
          Manage an invitation
        </a>
      )}
      <small>
        Published by Padel Labs. Our connection and account pages are hosted at admin.padelnachos.com.
      </small>
    </>
  )
}
