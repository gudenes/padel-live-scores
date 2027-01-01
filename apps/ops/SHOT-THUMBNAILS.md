# Shot Explorer thumbnails

Run from apps/ops on a trusted machine with DATABASE_URL, tsx and FFmpeg.
Keep all recordings, images and indexes outside Git and public storage.

## Local generation

Place or link the exact canonical recording at `$SHOT_VIDEO_DIR/<upload UUID>`
(default `.next/cache/scouting-video`). The generator selects the ready upload
named by the current report, checks the local recording size before extraction,
and uses the same timed contacts as Shot Explorer. Use a trusted mirror since a
file length alone cannot establish that two recordings have the same content.

```sh
npx tsx scripts/shot-thumbnails.ts "$UPLOAD_ID" --local
npx tsx scripts/shot-thumbnails.ts --pending
```

The first command regenerates one report. The second is a local batch job for
an ingestion hook or schedule. It scans the mirror and skips revisions with a
completed manifest. It never uploads. Use the single-upload command to repair
a damaged local package. Neither command installs a scheduler.

Optional trusted JPEG inputs live at `$SHOT_STILLS_DIR/<upload>/<revision>/`.
Use a point number and zero-based contact index, e.g. `59-6.jpg`. For curated
covers use `highlights.json`, an array of up to 12 objects with number and title,
plus images such as `224-cover.jpg`. Without a selection the longest winning
rallies supply the covers. Missing stills are extracted 100 ms before contact,
clamped to the rally start. Cards are 320 × 180 AVIF. Covers have a maximum
size of 960 × 540. The generator writes the manifest last under
`$SHOT_FRAME_DIR/<upload>/<revision>/v1/` (default root `.next/cache/shot-frames`).
The local app also supports legacy JPEG folders.

## Private publication

Use the existing R2 video credentials only for remote operations. Review the
local match first. The publish command writes to production storage when using
production credentials. Verification reads the stored objects and compares
them with the local files.

```sh
npx tsx scripts/shot-thumbnails.ts "$UPLOAD_ID" --publish
npx tsx scripts/shot-thumbnails.ts "$UPLOAD_ID" --verify
```

Objects are addressed by content under `shot-frames/v1/<upload>/<revision>/`.
An existing object must match exactly. Publication verifies each image before
creating the immutable manifest. A report revision or replacement upload needs
a fresh package. Production checks report access on each image request, caches
validated data in a bounded server cache, and disables public and browser
storage of the private images. Missing packages leave text and playback usable.

## Automatic production frames

The admin Railway service needs FFmpeg in its runtime image. Include
`ffmpeg` in `RAILPACK_DEPLOY_APT_PACKAGES` on padelnachos-admin before building.
A ready canonical recording linked to a report with timed contacts works
without a batch publication. The first request for a visible card or cover
seeks the private video at the indexed contact, then caches the AVIF in
`shot-frames/auto-v1/<upload>/<revision>/`. The app limits concurrent
decodes to two per process. Report access is checked on every request.
Published manifests take precedence on page load. Invalid manifests fail
closed. If a valid upload or revision changes, a new cache is used.

To check existing reports and warm the first cover for each, run
`npx tsx scripts/warm-shot-covers.ts --publish` with approved storage access.
It writes missing automatic covers, reads them back and checks dimensions.
It also checks an existing cover from each published package. Other images
populate on demand. This operation does not edit reports or source videos.
