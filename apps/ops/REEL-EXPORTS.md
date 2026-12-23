# Enabling Create reel for a match

The editor uses the report's exact canonical video and revision. If the video changes or a new revision is saved, validate the calibration against that version before publishing again. Keep the source video, scoring data and graphics out of Git and public storage.

## Prepare a directory outside the repository

- `manifest.json` contains version 1, matchId, uploadId, reportRevision, sourceWidth (1920), sourceHeight (1080), fps (30), bytes and points. Use a constant 30 fps MP4 matching the ready R2 upload.
- `mask.png` is the 575 × 178 replacement for the broadcast score area on that recording.
- Each point from 1 through the last has a numbered JSON file such as `1.json`. Include the point number, rally ID, first, serve and finish frames, the per-frame center array, gap and before/after score PNG data URLs (660 × 120). Use the score checkpoint format in `reel-model.ts` for check. Review the rendered scores against the report, including tiebreaks, and check framing and mask placement on the original video.

## Validate and publish

From `apps/ops`, use a trusted environment with the existing database and private R2 video variables. Run the publisher with tsx and the external directory. The default check reads the current report, verifies the source size and checks the full timeline, shot bounds and image dimensions. It does not generate camera paths or graphics.

```sh
npx tsx scripts/publish-reels.ts "$CALIBRATION_DIR" --check
npx tsx scripts/publish-reels.ts "$CALIBRATION_DIR" --publish
npx tsx scripts/publish-reels.ts "$CALIBRATION_DIR" --verify
```

Publishing writes content-addressed objects to the private video bucket under `shot-reels/v1/<match>/<upload>/<revision>/`. The app sees the manifest only after every object has been verified. Retrying the same package is safe. A conflicting manifest fails without replacing the original. Verification reads the stored files back without writing. No database update or new deployment is needed for additional calibrated matches.

Open the match in Shot Explorer and choose **Create reel** from the highlights or an individual shot. Check the preview and export a sample MP4 in desktop Chrome. The browser handles encoding and download. The server checks report access for both the video and the per-point assets.
