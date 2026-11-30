# Shot maps in published analysis

Worker completion prepares `result.shotMap` after viewer validation and scouting review preparation, before the existing attempt-guarded job completion update. This is derived from existing tracking chunks, current saved scouting, player identities and contact annotations. No new CV inference or schema migration is required.

The saved map includes all recorded contacts, separate rally/winner/UE/FE outcomes, source-video timestamps, normalized half-court coordinates, estimated/verified timing and exclusion reasons. A published map is still provisional tracking, not human verification. Missing final contacts, alignment, identities, camera cuts and tracking gaps keep the existing exclusion rules.

The authenticated shot-map endpoint verifies match/video/job ownership and current input revisions before serving the snapshot. Its fingerprint includes algorithm version, viewer prefix and manifest, scouting, annotations and resolved alignment. Object keys are canonicalized so PostgreSQL JSONB ordering cannot invalidate unchanged inputs.

Older results, changed scouting/annotations/alignment and failed preparation use the same generator on demand. This read path does not write production data. Previously processed matches need no republishing or CV rerun to display maps once the feature ships; they still need usable saved contact timestamps and alignment. Bulk persistence of old maps is not part of this change.

Snapshot preparation has a 45-second tracking-download budget. Missing chunks, timeouts or invalid data record `preparation_failed` instead of preventing tracking publication. These failures are retried on demand; transient missing files are never saved as permanent shot exclusions. No viewer or no scouting records an explicit unavailable status. A complete map can contain excluded events when the underlying evidence is insufficient.

Validation: shot mapping, normalization, shared filters, publication revision invalidation, JSONB ordering, transient failures, cancellation, canonical/manual scouting selection and invalid anchors are covered by the focused Vitest suites. Tests use fixtures and mocked storage/database; no live job was published or backfilled.
