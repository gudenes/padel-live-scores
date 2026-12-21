# Vision shot library

Go to **Workspace → Content → Vision Shot Library** at [/shot-library](https://admin.padellabs.tech/shot-library). The page, its API and its video relay require a signed-in operator. No player-facing access or training job is enabled.

## Compare and review

- Start with the two forehands EX002 and EX004. Pick a shot or choose a clip from Browse. A and B are identifiers, independent of grade. Check the camera angle and scope. Use the five phase buttons to align distinct source times. Video plays each clip independently. Select a phase to realign them.
- Use Skeleton to show or hide the overlay. Frame view uses the current phase pose. Full-motion overlay video shows the original extraction where available. Measurements always refer to the selected phase. Strike is an estimated window. T denotes a torso length, angles are in degrees and a dash indicates a withheld or missing value. The measurements are 2D projections.
- Review A or B before revealing cues. Choose a grade for the specific execution, record a concrete observation, then save. Reviewed requires a grade and at least five characters of evidence. A hold prevents approval. Excluded and Archived are reversible. Use Browse and the status filter to find these clips again.
- Under **Labels & measurements**, select the phase, adjust the source time or measurements, add a note and save. For newly analyzed videos, use the frame slider or Previous frame and Next frame. The pose and measurements follow the selected frame. For clips without tracked samples, changing a time clears the old values and detaches the old pose. Changing handedness clears wrist height and hitting elbow. Recheck the grade after making a correction. Changes are checked against the revision you opened. Reload on conflict.
- **Original data & revision history** loads the initial evidence or one of the most recent 25 revisions into a pending draft. Inspect it and add a reason before saving. Raw tracking downloads always contain the original detector output, including points that were withheld from scoring.
- Browse filters by clip ID, shot, grade and review state. Export reviews includes the current metadata and decisions. Export references produces a batch without reviewer decisions or media. Each export respects the current filters. A reviewed grade is separate from rights clearance for distribution and training.

## Growing the library

1. Use **Add clip → Upload MP4**. Give the crop a unique ID and select the shot, side, hitting hand and camera angle. Include a single complete repetition with the wrists, shoulders, hips and feet visible, ideally 1–5 seconds. Use a standard web-playable MP4 up to 20 MiB and 30 seconds. Extraction needs at least 11 frames and 5 fps.
2. The upload is saved immediately. Analysis runs in the background even if you leave the page. A new clip opens in Compare and refreshes as it progresses. Check the skeleton and the five estimated phases before grading. Warnings call out ambiguous motion or missing joints. If extraction fails, check the hand and trim, then retry a temporary failure or upload a clearer crop under a fresh ID. Failed new uploads have placeholder timings until manually corrected. Exclude unusable examples.
3. For pre-analyzed clips, use **Add clip → Import measurements** first. Export references shows the vision.shots.1 format. Batches accept up to 100 IDs and 1.5 MB. Each phase has 17 nullable keypoints in the original centered square coordinate space and four nullable values in wrist, right knee, ankle span and hitting elbow order. Times are absolute seconds from the source. Use source "upload" for local origin or an 11-character lesson ID.
4. Open each new metadata record in Review and attach the matching crop. Confirm identity before attaching. The server checks length within 80 ms but cannot verify the subject. Automatic analysis preserves imported measurements. **Use automatic phases** loads the five estimates into a draft for review. Upper and lower body restrictions still apply. Holds stay on hold. To replace a recording, archive the old one and use a new ID.

## Interpreting the estimates

YOLO26s pose tracks 17 joints on one player at up to 30 fps. A joint needs 0.70 confidence. Torso length is the median reliable distance between shoulder and hip midpoints. Wrist height is relative to the hitting shoulder, positive upward. Ankle span is horizontal. The right knee and hitting elbow use the 2D included angle. Measurements take the median over the center frame and up to two neighbors on either side. The center and at least two other readings must be reliable. The bandeja elbow at strike is withheld.

The detector uses wrist motion relative to the shoulders, including reach for volleys and height for overheads. Slower frames on either side suggest Set and Finish, with quieter positions for Ready and After. Verify Strike against the footage. The detector does not observe ball contact or assign a grade. Multiple players, repeated swings and occlusion can produce plausible but wrong estimates. Choose a similar camera angle before comparing.

## Operations

Apply migrations 20261221130000 and 20261221153000 before deploying admin. Tables use RLS and revoke direct anonymous and authenticated access. Back up the library tables and private R2 bucket together. The relay resolves allowlisted assets and supports single byte ranges. Initial bundles contain video.mp4, overlay.mp4, poster.webp and track.json under vision/shot-library/{media}/. New uploads retain video.mp4 there and store derived files under a claim UUID. Only the completed claim is served.

Build the separate private Railway service vision-shot-pose from a temporary context with just the Dockerfile, requirements.txt, server.py, extract.py and motion.py from apps/shot-pose plus the approved YOLO26s 448 ONNX export as pose.onnx. The build verifies its digest. Never commit model weights, media or credentials. Keep the service internal on port 8080 with no public domain. Set the same random VISION_SHOT_KEY of at least 32 characters on admin and the worker. The worker needs no storage or database credentials. It accepts authenticated MP4 bytes, returns four multipart files and removes the temporary directory.

The admin process claims uploads on receipt and polls Postgres every 15 seconds. The seven-minute lease recovers interrupted work. Transient errors receive up to three attempts and unusable crops go directly to manual review. Review writes are locked during extraction. Older records with no queue state remain untouched.

Run the shot-library and shot-library-ui Vitest suites from apps/ops. Run python -m unittest from apps/shot-pose and optionally run benchmark.py against a private Execution review directory. That replay compares stored tracks to existing markers and cannot establish accuracy on unseen recordings. Verify anonymous API denials, then check upload, playback, phase adjustment and comparison in an operator session.

## Shared Vision and Lab Vision taxonomy

The canonical catalog lives in apps/ops/src/lib/vision-taxonomy.ts. Both Lab review modes use the same keyboard labels, side values and contact IDs. The shot library derives the contact from each saved shot and side. The legacy fields remain readable. The review export includes classification and the reference export retains the teaching role inside each clip.

Browse by teaching role or comparison group. Compare keeps the same stroke side and gives priority to the corresponding teaching role. Check handedness, feed height and viewpoint before interpreting projected angles. The displayed side refers to the stroke. Racket hand is separate.

- **Gold reference** is the preferred demonstration for the specific visible cue. Use only a full-body reference and check the limitations in its cue.
- **Supporting example** illustrates a variation, another repetition or a limited view. An example on Hold remains excluded from measurement comparisons.
- **Correction** demonstrates the change taught in a lesson.
- **Error** demonstrates a specific fault. The label applies to the movement in this repetition.
- A new clip starts unclassified. Open Review to set a teaching role. Add an explanation and save. Coaching approval, grading, media rights and training eligibility remain separate decisions.

A backhand lob has the ID lob.backhand. A return can be a lob, and an incoming wall rebound does not imply a Bajada or Contrapared. When only the point role or rebound is known, retain Unknown as the stroke. Preserve Unknown for an unobserved side. Existing model training buckets remain unchanged.

### Gateway rollout

Apply the 20261221210000 migration in installations with the private Vision control schema. Run `node apps/vision-taxonomy/export.mjs /path/to/private/gateway` with Node 24+ as part of the private gateway build. Keep its capture options in sync with the generated catalog. The gateway accepts X-Vision-Contact on job creation, validates it against this catalog, maps it to the processor code and persists only the ID keyed by owner and job. Job reads join these IDs only to upstream-authorized results. Old recordings derive a conservative label from their processor code. The Vision UI uses Spanish labels and Lab uses English labels. No private references are copied to the player-facing service.
