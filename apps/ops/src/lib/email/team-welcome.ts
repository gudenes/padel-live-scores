import { Resend } from 'resend'
import { teamWelcomeTemplate, type WelcomeRole } from './team-welcome-template'

export async function sendTeamWelcomeEmail(opts: { to: string; role: WelcomeRole }): Promise<void> {
  // Padel Labs may be verified in a separate Resend account from admin sign-in.
  const key = process.env.TEAM_WELCOME_RESEND_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim()
  if (!key) throw new Error('Welcome email service is unavailable.')

  const result = await new Resend(key).emails.send({
    from: 'Padel Labs <hello@padellabs.tech>',
    to: opts.to,
    ...teamWelcomeTemplate({ email: opts.to, role: opts.role }),
  })
  if (result.error || !result.data?.id) throw new Error('Welcome email was not accepted.')
}
