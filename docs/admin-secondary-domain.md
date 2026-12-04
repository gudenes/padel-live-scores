# Admin secondary domain trial

`https://admin.padelnachos.com` remains primary. `https://admin.padellabs.tech`
is an additional hostname for the same Railway admin service, database and assets.
There is no redirect between report URLs and no change to the canonical MCP
issuer, welcome-email URLs, extension sign-in URL or deployment verification URL.

## Release configuration

The admin service must have no nonempty `AUTH_URL` or `NEXTAUTH_URL`: Auth.js v5
must infer the request host. Clear the existing AUTH_URL override to an empty
value with skipDeploys before deploying this revision; keep all auth secrets intact. The request-aware configuration accepts only the two
explicit admin hosts in production. Public health/version routes bypass auth so
Railway health checks do not need a public host header.

Google continues to use its existing registered callback at
`https://admin.padelnachos.com/api/auth/callback/google`. Auth.js's signed-state
redirect proxy returns a secondary-domain sign-in to that domain. No additional
Google OAuth scope, client or credential is needed. Production cookies on the
old domain retain their existing name/domain; Labs uses a secure, HTTP-only,
host-only session cookie. Sessions are independent across the two domains.
Password reset links remain on the primary domain.

DNS on the existing Cloudflare padellabs.tech zone:

- CNAME `admin` → `jsn1fhjr.up.railway.app`, DNS only.
- TXT `_railway-verify.admin` → Railway ownership value for custom-domain ID
  `b4799dd0-669e-4066-81ea-30f995bc6881` (retrieve using Railway domain status).

Do not remove or modify the old domain or its DNS. Do not enable a canonical
redirect during this trial.

## Compatibility

Scout 0.2.20 allows the two exact hosts. Existing 0.2.19 installs continue working
with the primary address. Update/reload the extension to control video from the
Labs address. The worker prefers its existing session and can fall back to a
Labs-only session when the old host is signed out. Saved local scouting is kept.
The embedded Scout assets and downloadable ZIP/checksum are synchronized.

MCP clients and server relays retain their existing canonical endpoint. A
primary-domain migration, issuer change or redirect is a separate later step.
Browser-local moments/preferences/caches are origin-scoped and do not move
between domains. Server-saved reports, permissions, videos and analysis do.

## Checks

Automated coverage includes exact origin rejection, primary/secondary cookie
behavior, OAuth proxy state round trip/forgery rejection, extension connection
fallback, API permissions, relayed movement, and existing Scout regression tests.
After deployment verify health/version and unauthenticated protection on both
hosts, Google sign-in on Labs, existing primary session access, a report/export,
and Scout download. Do not mark the new address primary as part of this rollout.
