import Link from 'next/link'
export const metadata = { title: 'Padel Labs for ChatGPT | Support' }
export default function Support() {
  return (
    <>
      <h2>Get help</h2>
      <h3>Need access?</h3>
      <p>
        In ChatGPT, try a player total or comparison first. For histories and participation counts, use the
        email on your invitation. If Google shows the wrong account, sign out and choose the invited address.
        Contact us for an invitation or renewal.
      </p>
      <h3>Want to disconnect?</h3>
      <p>
        Open <Link href="/mcp/chatgpt">connection settings</Link>, sign in and confirm Disconnect ChatGPT. You
        can also remove Padel Labs in ChatGPT. To delete stored data, email us.
      </p>
      <h3>Missing an event?</h3>
      <p>
        Include the player, season and event when reporting a correction. For connection issues, include the
        time and error message. Never send passwords, sign-in links or tokens.
      </p>
      <p>
        Contact Padel Labs at <a href="mailto:hello@padellabs.tech">hello@padellabs.tech</a>.
      </p>
    </>
  )
}
