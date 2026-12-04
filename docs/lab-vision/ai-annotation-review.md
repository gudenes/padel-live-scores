# AI review of existing annotations

The first release adds one **AI review** tab to Lab Vision, also available at `/lab-vision?tab=ai-review`. It reviews existing shot annotations without requiring a dataset snapshot, training run or evaluation import.

## Operator workflow

1. Open AI review. The page loads the annotation library and previous findings.
2. Optionally select a detailed shot class, then choose **Review next 5**. The app processes a bounded batch sequentially; each example sends five nearby source frames to the configured vision model.
3. Inspect the clip, saved contact box, proposed class and separate box/class/timing findings. Evidence timestamps jump to the relevant moment.
4. Accept or reject the finding, or request another human review. These decisions record an assessment; they do not edit the annotation.
5. To correct a class or box, open the existing annotation editor and save a human revision. A corrected revision can receive a new review. Earlier findings remain attached to their original evidence.

Cancel stops future batch work. A request already submitted may finish and appear after refreshing. Failed examples require an explicit retry. The page does not retry providers automatically or start training.

## Data integrity and limits

- Reviews use the latest non-rejected Shot contact revisions, including labels awaiting human review. Classes outside the current trainer can still be checked.
- Source labels and contact boxes are copied into an immutable review record. A hash identifies the captured annotation inputs. Review storage is separate from human annotations and training artifacts.
- Each annotation revision is queued once per prompt/rubric version. Corrected, excluded or superseded source revisions cannot initiate another paid review. Older findings remain inspectable.
- The versioned class rubric is a draft diagnostic aid. The evaluator may abstain when contact, bounce or trajectory evidence is unclear. It cannot invent a new class.
- Five timestamped JPEG frames are captured by an isolated browser decoder. The server validates and re-encodes the frames, constructs the box overlay/crop, and validates structured model output.
- Evidence hashes identify what the browser submitted. The server does not independently authenticate those pixels against storage. Findings are proposals, not ground truth or measured box IoU.
- The API bounds queue batches to 20, permits at most three attempts per review and 20 starts per operator per hour, and uses an atomic lease to prevent duplicate concurrent provider calls. The main action processes five examples.

## Deployment

Apply `supabase/migrations/20261204190000_lab_vision_ai_reviews.sql` in the intended environment. It creates review and attempt tables with RLS enabled and no anon/authenticated grants. It does not update source annotations or training data.

Configure `OPENAI_API_KEY` on the admin server. `LAB_VISION_REVIEW_MODEL` selects the image-capable reviewer; otherwise the existing `OPENAI_MODEL` or `gpt-4.1-mini` default is used. Missing configuration is shown in the UI. Ensure the selected model supports images and strict structured output.

Follow the repository deployment procedure: test and review the change, merge to main, then run `scripts/deploy.sh admin --dry-run` and deploy from a clean checkout of origin/main. Verify the served SHA, authenticated AI review page, source video capture, one real review and persisted finding reload. Assess actual reviewer usefulness against human judgment before increasing volume.

Run the relevant checks from `apps/ops` with `npm test -- src/lib/lab-vision`, TypeScript and the production build. Unit/integration provider responses are mocked and do not establish AI accuracy.

This release adds no class-management screen, dataset level/gender fields, model comparison dashboard, detector retraining or automatic model release.
