# Coordinated Projects and probability release

User authorized a combined release on 2026-11-28. PR #860 includes Projects, the probability eligibility implementation from the `Limit probability calculations to FIP…` chat, and preservation of the code already deployed outside main.

## Production preservation

- Admin: existing source matched the Live Race checkout at 502174de. Those commits are included.
- Worker: source restored for tournament-source-validation, its scheduler/environment wiring, and the safer FIP orphan-pruning snapshot. Source recovered from the prior deployment checkout without modifying it.
- Compared all 166 running worker JavaScript files with the reconstructed build using the TypeScript printer to normalize formatting and source-map comments. After probability changes, only live-score-state, live-odds-updater, and model-prediction-snapshot differ, plus the new probability-eligibility module. Existing production behavior is preserved.
- The tournament source validation schema migration already exists on main. Projects adds its own account-owned table; that migration was applied before deployment with RLS enabled.

## Behavior and validation

Projects dynamically collect matches by saved player/pair/tier/round/date rules, show scouting progress, and offer compact two-row lists with score, round/duration filters and pagination. Byes, walkovers and cancelled matches are excluded.

Probability computations and views allow Premier Major, P1, P2, Finals and FIP Platinum. Live calculations require recent non-inferred point data and valid score state; unchanged scores skip recomputation. Missing predictions no longer display artificial 50/50. Stale point feeds are labeled.

Worker production build passes; all 1,900 worker tests pass. Combined admin tests: 138 passing across 19 files. Full admin production build is required before merge.

Merge triggers the worker deployment. Deploy admin separately from the merged clean origin/main checkout using scripts/deploy.sh, first with --dry-run. Verify both running releases after deployment.
