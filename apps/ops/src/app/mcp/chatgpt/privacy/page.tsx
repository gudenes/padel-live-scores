import Link from 'next/link'
export const metadata = { title: 'Padel Labs for ChatGPT | Privacy policy' }
export default function Privacy() {
  return (
    <>
      <h2>Privacy policy</h2>
      <p>
        Padel Labs operates this ChatGPT connector. ChatGPT sends us tool inputs such as player names, season,
        event limit or minimum starts. We use them to answer the request and return reviewed sports data to
        ChatGPT. We do not request the full conversation. Keep personal information out of search fields.
      </p>
      <h3>Optional account linking</h3>
      <p>
        Totals and comparisons require no Padel Labs account. For invited features, we use your account ID,
        email, available profile details, invitation and authorization records to verify access. Passwords are
        stored as hashes. Google handles Google sign-in without giving us inbox access. Resend delivers email
        links.
      </p>
      <h3>Hosting and logs</h3>
      <p>
        Railway hosts the service and Supabase hosts our database. Linked access logs record the operation,
        time, grant and outcome without the question text. Infrastructure may log network and request metadata
        for security. ChatGPT processes your chat and results under{' '}
        <a href="https://openai.com/policies/privacy-policy/">OpenAI’s policy</a>.
      </p>
      <h3>Retention and your choices</h3>
      <p>
        We have no automatic purge schedule for account, connection or audit records. Expired credentials stop
        working. <Link href="/mcp/chatgpt">Disconnecting</Link> ends access but does not erase stored records.
        To request access, correction or deletion, email{' '}
        <a href="mailto:hello@padellabs.tech">hello@padellabs.tech</a>. We may need to verify your identity.
      </p>
    </>
  )
}
