# Vision shot library

Go to **Workspace → Content → Vision Shot Library** at [/shot-library](https://admin.padellabs.tech/shot-library). The page, its API and its video relay require a signed-in operator. No player-facing access or training job is enabled.

## Compare and review

- Start with the two forehands EX002 and EX004. Pick a shot or choose a clip from Browse. A and B are identifiers, independent of grade. Check the camera angle and scope. Use the five phase buttons to align distinct source times. Video plays each clip independently. Select a phase to realign them.
- Use Skeleton to show or hide the overlay. Frame view uses the current phase pose. Full-motion overlay video shows the original extraction where available. Measurements always refer to the selected phase. Strike is an estimated window. T denotes a torso length, angles are in degrees and a dash indicates a withheld or missing value. The measurements are 2D projections.
- Review A or B before revealing cues. Choose a grade for the specific execution, record a concrete observation, then save. Reviewed requires a grade and at least five characters of evidence. A hold prevents approval. Excluded and Archived are reversible. Use Browse and the status filter to find these clips again.
- Under **Labels & measurements**, select the phase, adjust the source time or measurements, add a note and save. Changing a time detaches the old pose and clears the old values. Changing handedness clears wrist height and hitting elbow. Recheck the grade after making a correction. Changes are checked against the revision you opened. Reload on conflict.
- **Original data & revision history** loads the initial evidence or one of the most recent 25 revisions into a pending draft. Inspect it and add a reason before saving. Raw tracking downloads always contain the original detector output, including points that were withheld from scoring.
- Browse filters by clip ID, shot, grade and review state. Export reviews includes the current metadata and decisions. Export references produces a batch without reviewer decisions or media. Each export respects the current filters. A reviewed grade is separate from rights clearance for distribution and training.

## Growing the library

1. For a manually measured example, use Add clip → Upload MP4. Choose a unique ID, shot, side, hand and camera. Use standard web-playable MP4, 0.25–30 seconds and at most 20 MiB. The initial five time markers are placeholders at 5%, 25%, 50%, 75% and 95%. Check them manually. No pose detector runs on upload.
2. For pre-analyzed clips, use Add clip → Import measurements first. Export references shows the vision.shots.1 format. Batches accept up to 100 IDs and 1.5 MB. Each phase has 17 nullable keypoints in the original centered square coordinate space and four nullable values in wrist, right knee, ankle span and hitting elbow order. Times are absolute seconds from the source. Use source "upload" for local origin or an 11-character lesson ID.
3. Open each new metadata record in Review and attach the matching crop. Confirm identity before attaching. The server checks length within 80 ms but cannot verify the subject. IDs are insert-only. To replace a recording, archive the old one and use a new ID. This preserves the link between footage, measurements and reviews.

## Operations

Apply the 20261221130000 migration before deploying admin. Tables use RLS and revoke direct anonymous and authenticated access. Use the existing admin database pool and private R2 video bucket. The storage prefix is vision/shot-library/ followed by a generated UUID per clip. The relay resolves the key from the database, serves only allowlisted assets and supports single byte ranges. Initial bundles contain video.mp4, overlay.mp4, poster.webp and track.json. UI uploads add video.mp4. Metadata, reviews and version history are stored in Postgres. Never commit footage or credentials. Back up the library tables and bucket together.

Run the shot-library and shot-library-ui Vitest suites from apps/ops with both workspace and admin dependencies installed. Verify GET /api/internal/shot-library and the media endpoint both deny unauthenticated requests. Check playback and clip editing in an operator session.
