# Team welcome email

Team access sends one welcome after an active grant or restoration commits. Role changes on active accounts, suspensions and rejected requests skip delivery. The sign-in button links to the existing admin login page. It contains no token and grants no access on its own.

The Padel Labs logo, headline, grid and lime button match the login screen. HTML and plain text include the sign-in address, Google and email-link instructions, and a first step for the Viewer, Scouter or Administrator role. The headline, role and button remain readable with remote images disabled.

## Before deploying

1. Confirm that Resend has verified `padellabs.tech` and enabled sending in the account that owns the sending key. Confirm who receives replies at `hello@padellabs.tech`.
2. If the existing `RESEND_API_KEY` cannot send for this domain, configure `TEAM_WELCOME_RESEND_API_KEY` on the admin service with a sending key for the verified domain. It takes precedence only for team welcomes. Keep `AUTH_EMAIL_FROM` and other email settings unchanged.
3. With authorization, check an invitation to a controlled inbox. Verify the From header is `Padel Labs <hello@padellabs.tech>`, the role matches the grant and the button opens the admin login page.

The sender is fixed. A rejected message or missing provider ID results in a delivery warning. The grant remains valid and the app never retries under a different brand. Provider acceptance alone does not confirm inbox delivery.

## Tests

Run `npm test -- src/lib/__tests__/team-welcome-email.test.ts src/lib/__tests__/team-access-api.test.ts` in `apps/ops`. These tests mock delivery and database access.
