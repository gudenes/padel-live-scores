# Lab Vision on the Mac

## Player-only analysis (optional-ball release)

New analysis defaults to player tracking and movement. Enable **Include ball tracking** before starting a sample or full run to also process ball and racket detections. This selection belongs to the new job; active jobs and historical results are unchanged. Player-only runs omit the ball stage from progress and remaining-time estimates. Activity windows still use player poses and movement.

This requires the standalone `gudenes/lab-vision` v0.3.1 worker and the matching admin release. Older workers leave player-only jobs queued, so they cannot silently ignore the selection. The standalone versioned installer is the current installation path; the older embedded worker and restart-based installer documented below are historical. Release and activate v0.3.1 after any active analysis completes. No database migration is needed.


The admin app queues analysis against a private uploaded video. An authenticated Mac worker polls outbound HTTPS, downloads only that owner's queued video, runs the existing pose/player, movement and WASB stages, and uploads a result archive to private R2. There is no inbound laptop port, browser-to-localhost dependency, or cloud inference charge for these stages.

## Operator flow

1. Add video in the report. Select first serve and a clear setup frame; confirm court, net and four player names.
2. Upload the same file to Cloudflare. The confirmed setup is associated by filename and exact byte size; a different file is rejected.
3. Connect the Mac once. Download the private connection file from **Connect or manage my Mac**. Store it at `~/Library/Application Support/Padel Labs/lab-vision-worker.json` with mode 0600.
4. Start `apps/lab-vision-worker/start.command`. It uses the existing `/Volumes/Crucial/dev/padelgod/video/.venv/bin/python` environment and prevents idle sleep only during an active job. Config may override `work_dir`, `pose_weights`, and `ball_root`; `LAB_VISION_PYTHON` overrides Python.
5. Click **Run analysis on my Mac**. Start with 60 seconds to review setup, then choose full match. The app shows connection, stage, stage progress, stop, metrics and the downloadable result bundle.
6. Keep the Mac awake and the external drive mounted. Closing the browser does not stop processing. Disconnecting the worker revokes its credential and stops new job access; an active worker stops at its next heartbeat.

The wrapper can be installed as a login LaunchAgent on this Mac. Credentials remain outside Git; the server stores only SHA-256 token hashes. Rotate by connecting a new worker and disconnecting the old one.

## Saved movement for the viewer

New worker publications include `movement-NNN.json` next to the existing minute chunks. The manifest advertises `movement: {version: 1, chunks, timebase: "source-video-seconds"}`. These contain the same observed one-second speed/zone/heat samples and smoothed motion/acceleration samples previously derived in the browser. Derivation runs over the complete analysed interval before partitioning, so minute boundaries do not split observation windows. Inference, gaps, camera cuts and speed limits retain the browser rules; cross-language parity tests guard this contract.

The completion endpoint accepts legacy packages or the full new package, checks every upload, and rejects a mismatch between movement metadata and files. The authenticated asset route serves movement with the same permissions as tracking. Player Performance and Video Review prefer these samples and retain their shared IndexedDB cache. Old packages, unsupported versions or unavailable movement artifacts fall back to the existing browser derivation. Rally-specific summaries and sprint selection still use the current scouting intervals; video positions still load tracking windows.

Roll out the admin API/client before updating the Mac worker: an older API does not accept movement filenames. Restart the worker from the updated checkout after any active job finishes. Existing completed analyses are not republished automatically; they need a separate backfill from their saved tracking to gain the first-load benefit. This does not require rerunning inference. No database migration is needed. Bump the movement version in both implementations and the cache when changing derivation semantics.

## Queue and recovery

Migration `20261109210000_lab_vision_workers.sql` enables RLS and removes direct client roles. Only authenticated operators can create jobs for their own ready uploads. Workers can claim only jobs belonging to the credential owner. A partial unique index prevents simultaneous active jobs for one video. Advisory locks serialize claims per worker, row locks protect claims across workers, and attempt IDs fence stale heartbeats/results. A two-minute lease is renewed every ten seconds. Network loss exceeding 65 seconds stops child processes; a later worker can reclaim the job and reuse completed blocks. A local filesystem lock prevents two copies using one work directory. Cancellation is checked at heartbeat and subprocess/download boundaries.

## Pipeline provenance and output

`apps/lab-vision-worker/engine` preserves the latest World Cup tracker and WASB/refinement scripts plus the established stabilization/gap/zone algorithms. The adapter removes match-specific file paths and calibrates team colour prototypes from the user-confirmed reference frame. Player names are seeded from foot marks, team order from the report. Similar kits or hidden setup players fail explicitly rather than guessing identities.

The input video is retained unchanged. A separate analysis-only native-resolution CFR30 copy supplies the tracker and WASB, preserving original file seconds. Audio remains in the hosted original. Pose is sampled at 30 Hz; movement metrics use the established 10 Hz stabilized observations. Completed blocks are reused on interrupted-job recovery.

Results include raw 30 Hz poses, calibrated tracking, observed and separately labelled inferred distance, one-second observed peak speed, zone occupancy, refined image-space WASB trajectory, segment snapshots, calibration, source time mapping and a manifest. The app shows summary metrics and offers the full private archive. On completion, the worker also uploads a private viewer manifest and minute-sized tracking chunks. After the server validates all files, the report automatically connects the 3D court and Player performance. No manual linking or copying is required. Output remains model estimates, not verified scouting.

The viewer follows original file time and uses the uploaded video ID. Player performance maps stable report player IDs captured during setup (older setups use exact names only). Samples show the processed window and sample distance; a later short sample cannot replace a longer completed analysis of the same upload. Average speed uses valid observed movement time, including stationary observations, excluding gaps and camera cuts. The 3D ball is a court-plane projection, not reconstructed flight height.

Update an existing installation by running `python3 apps/lab-vision-worker/install.py`; it retains the private connection config. Older completed jobs without viewer files remain downloadable; run the updated worker to produce connected results. A newer uploaded video never inherits results from a previous upload.

Camera cuts and rejected views are not bridged. Gaps are bounded; inferred movement does not inflate peak speed. Generic jobs do not yet configure scoreboard replay rejection, so same-angle replays and dead time need review. Contact, direction and shot classification are excluded. WASB coordinates are image-space detections, not measured 3D ball flight.

## Dependencies

The current machine already has PyTorch MPS, Ultralytics, OpenCV, NumPy, PyYAML, requests, ffmpeg/ffprobe, the existing pose weights, and WASB-SBDT checkout/weights. No model weights are committed. GPU processing is deliberately single-job sequential to avoid competing MPS memory use. Run a setup sample before scaling to another camera or kit combination.

## Active play and dead-time removal (Beta)

Viewer publication now derives `manifest.activity` from packaged poses, observed movement and the refined image-space WASB track. It uses the established detector: 0.5-second bins, torso-normalized wrist motion, movement/ball evidence, a two-second lead-in and three-second finish buffer. Windows never bridge coverage/camera segments. These are estimated activity sections, not scored rallies or shot detections.

Times are source-video seconds, independent of scouting broadcast offsets. The app renders a separate clickable Active play lane and uses these same windows for Skip dead time. A partial analysis does not enable activity-based skipping for the whole video. No detections is an explicit empty result, not a fallback to guessed activity. Scouting timestamps outside the uploaded duration are flagged for alignment and not shown as valid events.

Older completed jobs require repackaging with the updated `publish.package` and the normal authenticated publication flow; no pose or WASB inference needs repeating. This code change alone does not migrate previously published cloud manifests or update an already installed worker. Do not restart a worker during an active job.

Activity backfill on 2026-11-10: completed job 0161c4f3-02ba-4776-a8b2-37eec3d6d34e republished with 90 activity windows (1469.4 seconds retained). Used saved poses and WASB only. Cloud viewer revision copied unchanged chunks to a fresh prefix, validated the manifest, and atomically updated the completed result with a compare-and-swap. Original archive and previous viewer prefix preserved; prior result backed up in the job publication-backups directory. Installed worker updated and launch agent verified running.

### Scouting clock alignment
Viewer manifests may contain `scoutingAlignment: {version: 1, offsetSeconds, method}`.
Video review subtracts this offset from original scouting start/end timestamps only;
tracking, activity and video playback retain their existing source-video clock. The
original scout, score replay and model outputs are not rewritten. Treat this as an
approximate reviewed mapping, not verified contact labels for training.

Match 2 World Cup backfill: first scout start 1794076679.329357 maps to clip 5s
(offset 1794076674.329357). Review evidence and metadata are retained in
`/Volumes/Crucial/Apps/PadelLabs/alignment-review/` and
`/Volumes/Crucial/Apps/PadelLabs/match2-scouting-alignment.json`.
88 timed rallies now fit the clip; point 47 is a manually added score with no
saved timestamp and remains untimed. UI integration is local pending deployment.
The operator metadata revision script accepts either activity JSON or
`{scoutingAlignment: ...}` and preserves the prior publication for recovery.

### Backfill a completed match

From the repository root, run `npx tsx apps/ops/scripts/backfill-movement.ts JOB_ID OUTPUT_DIRECTORY --prepare`, then repeat with `--verify`. Preparation reads the current published tracking and runs the same Python movement derivation used by new analyses. Verification compares every sample with the TypeScript derivation and records a hash of the verified files.

For a cache-cold local preview, set `LAB_VISION_MOVEMENT_PREVIEW=OUTPUT_DIRECTORY` in the admin's ignored `.env.local` and restart the development server. Only the matching job/source revision is overridden; production ignores this variable. Each preparation gets a new browser cache key. Confirm movement filters and player performance load the saved samples, then remove the variable after testing.

After the admin supports movement assets, repeat with `--publish` to copy raw tracking and upload the verified movement files into a new revision. The job switches only after all files are checked, and only if its original result is unchanged. Original artifacts remain available. A later activity/alignment republish preserves movement files as well. Do not overwrite a prepared directory with data from another viewer revision.
