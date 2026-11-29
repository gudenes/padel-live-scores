# Worker storage relay

The optional `/api/lab-vision/worker/transfer` route supports workers whose network
cannot connect to the R2 S3 endpoint even though the admin host is reachable.
Version 0.3.2 workers select it after a failed direct transfer. No S3 credentials or
arbitrary destination URLs are accepted from the client.

Every request authenticates the existing worker token and checks its operator,
owner, assigned running job, attempt and unexpired lease. GET serves at most 8 MiB
of that job's owned ready source video. PUT accepts at most 8 MiB of actual body
bytes to a validated archive/viewer key derived from the job and attempt. Large
files use multipart uploads with one-hour HMAC tickets bound to their upload ID,
file, size and attempt. Complete verifies contiguous parts and stored size. Abort
removes an unfinished multipart upload. All responses are private/no-store.

The normal worker completion endpoint remains responsible for validating the
archive, every viewer file, manifest and report linkage. The relay does not mark
jobs complete or run inference. Existing workers remain compatible. Rollback can
disable the new route; new workers still try direct R2 first and retain local files
if neither path works.

## Hub movement reads (prepared; deployment required)

`POST /api/provider/movement` is a separate read-only relay for Hub. It uses
`HUB_MOVEMENT_RELAY_SECRET` (at least 32 characters), not worker credentials or
admin browser cookies. A signed 20-second scope binds actor, organization, team,
player and match. The Hub gateway checks current identity, membership, license
and roster access before issuing that scope and again before delivering results.
The relay verifies the signature, grant, season, canonical player participation,
ready video, completed analysis and chunk range. It derives object paths from the
stored analysis; callers cannot supply URLs or storage keys. Responses are bounded
to 24 MiB, private/no-store, and requests time out after 20 seconds.

The local Hub provider uses `HUB_MOVEMENT_RELAY_ORIGIN=https://admin.padelnachos.com`
and the same relay secret. It does not follow redirects or extend signed grants.
Completed chunk downloads survive an interrupted preparation. The complete
versioned result is atomically persisted in `.local/hub-movement`, keyed by
analysis ID, revision and viewer metadata. Published movement samples are reused;
raw tracking is derived only when published samples do not exist. Cache hits still
require the gateway's current team authorization. This local persistence is not
a production database migration or production materialization service.

Rollout: review/merge this isolated relay change and deploy admin using the normal
release script; configure the relay secret on admin and the local provider, then
enable the local relay origin and restart the local provider. Verify the Mexico
Round-of-16 analysis and a second cache read before claiming the match works.
Rollback: unset the local relay origin (direct R2 remains subject to the network
outage); disable the admin relay by removing its dedicated secret. No stored
movement or canonical data needs deleting.
