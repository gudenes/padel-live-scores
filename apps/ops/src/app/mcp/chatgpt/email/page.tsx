import { setupPath } from '@/lib/mcp/channel'
export default async function Email({ searchParams }: { searchParams: Promise<{ failed?: string }> }) {
  const failed = (await searchParams).failed
  return (
    <>
      <h2>{failed ? 'Email unavailable' : 'Check your inbox'}</h2>
      <p>
        {failed
          ? 'Wait a minute and try again, or continue with Google.'
          : 'Open the Padel Labs sign-in link in this browser to continue. You can close this tab afterwards.'}
      </p>
      <a className="ui-btn" href={setupPath}>
        Back to setup
      </a>
    </>
  )
}
