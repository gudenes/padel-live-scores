import Link from 'next/link'
export const metadata = { title: 'Padel Labs for ChatGPT | Terms of use' }
export default function Terms() {
  return (
    <>
      <h2>Terms of use</h2>
      <p>
        These terms apply when you use Padel Labs for ChatGPT. The connector provides read-only access to
        reviewed Premier Padel and FIP Tour participation data. This release offers no purchases or
        subscriptions.
      </p>
      <h3>Coverage</h3>
      <p>
        Check the season and coverage date with each answer. A start counts participation, regardless of a
        player’s results or partner. Data may be incomplete or corrected later. The service does not provide
        live scores, predictions or private scouting notes.
      </p>
      <h3>Responsible use</h3>
      <p>
        Use your own account for invited features. Keep sign-in details private. Do not circumvent access
        controls or usage limits, overload the service or use it to harm others. We may restrict abusive
        access.
      </p>
      <p>
        Read our <Link href="/mcp/chatgpt/privacy">privacy policy</Link> or contact Padel Labs at{' '}
        <a href="mailto:hello@padellabs.tech">hello@padellabs.tech</a> for help or corrections.
      </p>
    </>
  )
}
