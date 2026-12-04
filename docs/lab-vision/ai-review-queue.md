# Lab Vision: class and box review

Lab Vision Training & evaluation now has Classes, Dataset, AI review, Runs and Evaluation views. The first release adds diagnostic review and candidate comparison; it does not automatically change labels, train models or release candidates.

## Classes and collections

`shot-taxonomy.ts` supplies a versioned **draft review rubric**, not a claim that the evaluator is accurate. It preserves all existing annotation labels and distinguishes the detailed label, review family and training mapping. The eight-class training mapping is unchanged. For example, Bandeja and Vibora remain separate source labels while the current trainer learns Overhead.

Create an **all-class review collection** from Classes to inspect accepted labels that the trainer currently excludes, such as Chiquita, Block, Unknown and Other. These collections use `purpose: annotation-review`, `classMapping: review-taxonomy-v1`, `split: review` and `canTrain: false`. They cannot enter the local training or classifier evaluation paths. Valid source clip bounds are required. Training snapshots continue to enforce the existing contact and box eligibility checks.

A review collection freezes sample IDs, labels, boxes, source job/video, metadata, mapping and rubric version. AI findings and human assessments are separate records. The existing editor saves corrections as annotation revisions; neither an accepted finding nor an editor change mutates a frozen snapshot.

## Level and gender provenance

New snapshots include `sample.datasetMetadata`, resolved from linked records:

- Gender category comes from `matches.category`, with consistency checks against `players.category` where player records exist. Without a recorded match category, all four distinct linked players must have a known category; a mixed roster produces mixed. Conflicts produce unknown with a reason.
- Professional level comes from a recognised adult Premier/FIP `tournaments.level` or a complete roster with four positive recorded FIP rankings. FIP Promises and FIP Beyond do not imply professional level.
- Manual matches resolve each roster member using `existingPlayerId`, falling back to `id`. Unlinked or incomplete sources remain unknown.
- Rankings are the current recorded values at metadata resolution, not historical rankings at the video date. The resolution timestamp, competition tier, linked player IDs and source reasons are retained.
- Operator corrections require a reason and are attributed in the new snapshot. Previous snapshots remain unchanged. Gender is a recorded dataset category; it is never inferred from names, appearance or video.

## AI review operation

Apply `supabase/migrations/20261204190000_lab_vision_ai_reviews.sql` in the intended environment before enabling the queue. It creates operator-only review storage and an attempt ledger with RLS enabled and no anon/authenticated grants. It does not modify annotations or training artifacts.

Configure the existing `OPENAI_API_KEY` on the admin server. `LAB_VISION_REVIEW_MODEL` selects the vision-capable reviewer; otherwise the existing `OPENAI_MODEL` or `gpt-4.1-mini` default is used. Missing configuration is shown in the UI; preparing a queue does not call a model. Confirm the selected model supports image inputs and strict structured output before a live pilot.

1. Select a frozen snapshot or review collection.
2. Queue a bounded batch prioritised by unresolved labels, missing boxes, unverified hitters, pose proposals and rare classes. The UI can also focus on a class or classifier disagreements.
3. Inspect the clip, then explicitly request **Review boxes & class with AI**. An isolated browser video decoder captures five nearby frames without disturbing the visible playback. The same-origin video relay avoids exposing signed storage credentials to the model.
4. The server validates JPEG dimensions, size and timestamps, decodes/re-encodes the evidence, and builds an overlay/crop from the saved coordinates. It makes one bounded Responses API request. It does not fetch caller-supplied image URLs.
5. Review the independent box, shot and timing findings and their evidence timestamps. The evaluator may abstain. A suspected wrong label requires an existing concrete label; the model cannot create classes.
6. Accept or reject the **finding**, or request another human review. Open the existing annotation editor separately to save a corrected label/box.

Evidence provenance contains hashes, timestamps, model, prompt/rubric versions and usage. Pixels are browser-captured and are not independently authenticated against storage by the server; findings are diagnostic proposals, not ground truth. Gender, level and player reputation are not visual proof of a class. A tiny/occluded ball or sparse frame sequence may prevent a confident class or contact judgment.

Each action reviews one example; the API limits queued batches to 20, permits at most three attempts per review and 20 starts per operator per hour, and uses a database lease to prevent concurrent duplicate calls. There are no automatic provider retries. Failed or stale attempts require an explicit retry. Provider responses are validated before storage. Completed reviews are idempotent and do not call the model again.

Large queues load with cursor pagination. Explicit class/disagreement batches check the remaining pages before choosing new examples. Invalid source records are skipped with reasons. Reviews created under an older prompt or rubric remain inspectable but cannot run again under mismatched version labels; queue a new review under the current rubric.

## Comparison semantics

The dashboard compares two evaluations attached to the **same frozen snapshot**. It checks explicit hashes/mappings where present and recomputes labels and metrics from the saved snapshot rather than trusting imported scores. Legacy evaluations resolve their mapping through their original snapshot.

Available-clip coverage/accuracy remain visible for each model. Changes in accuracy, macro F1 and per-class scores use only the intersection of evaluated test annotation IDs. Zero overlap yields unavailable changes. Class support, precision, recall, F1, confusion pairs and level/gender slices remain visible; absent classes are not certified. Macro F1 averages only reference-supported classes. Legacy snapshots without metadata remain unknown.

These are **shot classification at supplied contacts** metrics. There is no invented box IoU, detector mAP or whole-video contact accuracy. Quantitative box evaluation requires independently corrected reference boxes and a detection evaluation path.

Use validation/development matches for iterative corrections and prompt tuning. Test examples can diagnose problems, but feeding their corrections into training means that match is no longer an untouched test. New datasets and retraining remain explicit actions.

## Validation and release

Run the Lab Vision tests from `apps/ops` using `npm test -- src/lib/lab-vision src/app/api/internal/lab-vision/ai-review`. The tests cover the taxonomy, comparison integrity, metadata resolution and SQL joins, immutable review collections, authenticated routes, provider/evidence validation, frame capture and persistent review lifecycle. Provider responses are mocked: these tests do not establish reviewer accuracy or incur AI usage.

Before a rollout, apply the storage migration, configure the reviewer, and pilot on independently adjudicated development examples. Track false flags, missed errors, abstentions, human acceptance and time/cost per useful correction. Preserve release approval and rollback of the existing vision model. The feature makes no production-model change.
