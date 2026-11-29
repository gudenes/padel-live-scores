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
