# Admin usage in PostHog

In PostHog, filter by `app_surface = admin` and `environment = production`. Use a trends insight on `admin_page_viewed` with unique users per day and break down by `role` or `screen`. For adoption of a particular feature, use `admin_feature_used` and filter on `feature` and `action`.

Break down either event by `$host` to compare `admin.padelnachos.com` and `admin.padellabs.tech`. Unrecognized origins are grouped as `other`. Earlier events have no hostname. Consent is stored separately for each origin. A staff account keeps the same pseudonymous ID across both domains, so a person can appear in both groups.

| Event | When it fires |
| --- | --- |
| admin_page_viewed | A consenting staff member opens a page or switches profiles or projects. Sorting, paging and text searches on the same screen do not count as extra views. |
| admin_feature_used | A consenting staff member views a supported report or profile tab, uses match filters, or initiates a CSV or JSON download. The Home preview also emits widget and metric group events. |

A download event records a browser download request. It cannot confirm that a file was saved. Activity from shared reports uses the existing separate shared-report events. A page may be counted before its data finishes loading.

The authenticated layouts use the PostHog EU Capture API. The public project token comes from `POSTHOG_ADMIN_PROJECT_TOKEN` if set, otherwise `NEXT_PUBLIC_POSTHOG_KEY`. Never put a personal API key in either variable. The admin collector is disabled outside production, on nonproduction Railway environments, when the token or `AUTH_SECRET` is missing, or when `POSTHOG_ADMIN_DISABLED=true`.

Consent is scoped to the signed-in account on this browser for up to 365 days. The account menu lets users change the choice. Shared report consent does not opt a user into staff analytics. Blocked storage, an opt-out or no decision prevents capture. The dashboard therefore measures consenting usage and is unsuitable for an audit log.

The distinct ID is a domain-separated HMAC of the account ID using the server signing secret. Rotating that secret changes the analytics ID and requires a fresh consent decision. Events contain static screen and feature labels, role and environment. The collector omits raw routes, record IDs, user names, email, search terms, cookies, referrers and screen recordings. PostHog receives a direct HTTPS request from the browser. The client asks PostHog to skip geolocation and person profile processing.

For a production smoke check after release, use a consenting test account. Open Matches and then a report, select Shot mix, and check PostHog Live Events for `admin_page_viewed` and `admin_feature_used` with `feature = report` and `action = shots`. Turn analytics off via the account menu and verify that further navigation sends no admin events.
