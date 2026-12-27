import Link from 'next/link'
import Image from 'next/image'
import { Court } from './Controls'
import './connect.css'
export const metadata = {
  title: 'Padel Labs for ChatGPT',
  description: 'Ask about professional padel tournament starts in ChatGPT.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <main className="pc">
      <Court />
      <div className="pc-wrap">
        <header>
          <Image
            loading="eager"
            unoptimized
            src="/brand/padellabs-white.png"
            alt="Padel Labs"
            width={166}
            height={44}
          />
          <span>CHATGPT &nbsp; / &nbsp; READ ONLY</span>
        </header>
        <div className="pc-grid">
          <section className="pc-copy">
            <p className="pc-kicker">[ PADEL LABS × CHATGPT ]</p>
            <h1>
              Ask about
              <br />
              pro padel.
              <br />
              <em>Get the stats.</em>
            </h1>
            <p>
              Compare players, explore their schedules and count tournament starts across Premier Padel and
              the FIP Tour.
            </p>
          </section>
          <section className="pc-card" aria-label="Padel Labs for ChatGPT">
            <div className="pc-pair">
              <Image unoptimized alt="Padel Labs" width={45} height={45} src="/brand/padellabs-icon.png" />
              <span />
              <span />
              <span />
              <Image unoptimized alt="ChatGPT" width={38} height={38} src="/brand/openai.svg" />
            </div>
            {children}
          </section>
        </div>
        <footer>
          <Link href="/mcp/chatgpt/about">About</Link>
          <Link href="/mcp/chatgpt/support">Support</Link>
          <Link href="/mcp/chatgpt/privacy">Privacy</Link>
          <Link href="/mcp/chatgpt/terms">Terms</Link>
        </footer>
      </div>
    </main>
  )
}
