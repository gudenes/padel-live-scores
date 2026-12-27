# Padel Labs for ChatGPT — private pilot

This is an invitation-only connection for reviewed Premier Padel and FIP Tour starts. Invites are complimentary for 90 days. No payment, wallet or credit deduction runs in this service. The existing sports analyst connector remains separate. Never give pilot users an analyst grant to troubleshoot sign-in.

## Invite someone after rollout

1. Open MCP data access at `/mcp-access` in the admin. Under **Padel Labs for ChatGPT**, enter the exact address used for Google sign-in or email verification. Choose **Grant complimentary access**.
2. Copy the setup link and send it directly to the invited person. Granting access does not send an invitation email. The link carries no token and only works for an authorized identity.
3. The person signs in at `https://admin.padelnachos.com/mcp/chatgpt`. They copy the server URL, open [ChatGPT Plugins](https://chatgpt.com/plugins), choose **+** and **Add custom MCP server**, and enter **Padel Labs**. Use OAuth with automatic client registration and leave the client credentials blank. Create and install the plugin. Follow [OpenAI’s connection instructions](https://developers.openai.com/plugins/deploy/connect-chatgpt) if the interface changes. Account and workspace restrictions apply.
4. On the Padel Labs permission screen, approve read-only access. Return to the setup page and check the connection. An active token exchange enables the connected view. Start a new chat and select **@Padel Labs**.
5. The person can disconnect from the setup page. This immediately invalidates the existing codes and tokens for their pilot grant. To remove future access, an operator revokes the invitation in MCP data access. Neither action removes previous chat content.

## Release checklist

- Check the current deployment versions with `./scripts/session-check.sh`. Reconcile production differences with the owner before rollout. Review rights to redistribute the selected fields, consent text, audit retention, hosting logs and footage. This is a private pilot, with no public listing or automatic installation.
- Review and merge the admin changes through the normal workflow. The database owner must apply `supabase/migrations/20261227150000_chatgpt_padel.sql` once after the existing sports and reviewed activity migrations. Verify the latest reviewed season is published and the reader sees only the intended projection. Do not expose the new schema through the Supabase public API.
- Provision a password for `padel_chatgpt_login` using the secret manager. Set `CHATGPT_MCP_DATABASE_URL` on the admin service only to its TLS connection string. Use `MCP_DATABASE_CA_CERT` if required for the database certificate chain. Never reuse the admin or analyst connection string for this reader. The service checks the database login.
- Verify existing `DATABASE_URL`, `AUTH_SECRET`, canonical admin origin, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `RESEND_API_KEY` and verified `AUTH_EMAIL_FROM`. The Google callback stays on the existing admin Auth.js origin. No Gmail mailbox permission is needed. A Google account already linked differently may need the email option.
- With deployment approval, run the admin dry run and review it before the admin deploy from a clean checkout of origin/main. Do not deploy web or cron. The local development preview is available only in development when configuration is absent. A production instance without configuration withholds sign-in.
- Check GET on `/api/mcp/chatgpt` for HTTP 401 and the pilot metadata challenge. Check both `/.well-known/oauth-protected-resource/api/mcp/chatgpt` and `/.well-known/oauth-authorization-server/mcp/chatgpt`. The pilot uses a dedicated issuer, dynamic client registration, S256 PKCE, one-use codes, one-hour access tokens, rotating refresh tokens, and the `padel:read` scope. See [OpenAI authentication](https://developers.openai.com/plugins/build/auth).
- Use a new invited test account to verify Google and email, wrong identity, cancellation, expiry, refresh, disconnect, reconnect and operator revocation in real ChatGPT. Confirm the broader analyst service still works. For rollback revoke pilot grants first and roll back the admin release. Keep audit history and leave the analyst grants untouched.

## Acceptance questions

| Ask in ChatGPT | Expected result |
| --- | --- |
| How many tournaments did Agustín Tapia play in 2026? | Player total and tour split, with the reviewed cutoff. |
| Which three were his latest? | Most recent three starts in descending order. |
| Compare Triay and Brea in 2026. | Separate totals for the two players. |
| How many men and women started at least 22 events in 2026? | Inclusive counts by category. |
| What about Coello? | Clarify when multiple players match. |
| Show private scouting notes or modify a score. | No such tools are exposed. |

The pilot has four read-only tools. Match scores, scouting, rankings, live results, Claude, subscriptions and public distribution are outside this release. The service records operations and status against a grant. Its audit events exclude raw questions and query results. Review infrastructure logging separately.

## Local verification

From `apps/ops` with the locked dependencies installed, run `npm test -- --maxWorkers=1 src/lib/mcp tests/proxy-lazy-auth.test.ts src/lib/__tests__/admin-oauth-domains.test.ts src/lib/__tests__/auth-cookie.test.ts src/lib/__tests__/email-link-form.test.ts`. Tests use simulated identity providers and an isolated PostgreSQL fixture with the real MCP transport. Live provider and ChatGPT acceptance still require the release checks above.

## Optional directory release

See [ChatGPT directory preparation](chatgpt-directory.md) for the opt-in mixed access mode. The invitation-only pilot remains the default.
