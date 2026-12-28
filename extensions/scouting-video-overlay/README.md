# Padel Labs · Video scouting (Corner overlay extension)

Scout players and save points in the side panel. The on-video overlay is now a compact, draggable playback remote. This uses the existing Corner overlay extension and its saved sessions; it does not migrate or overwrite the separate Video companion extension’s sessions.

Reload Corner overlay at chrome://extensions, refresh the video page, reopen its side panel and Connect video. Show video remote displays playback controls without the four player overlays. Keyboard shortcuts work while the video page or side panel has focus: J back 10 seconds, K play/pause, L forward 30 seconds, left arrow back 5 seconds and right arrow forward 5 seconds. The remote shows ±5-second controls directly. Extra controls provide +10 and −30 seconds. Skips are disabled during an open rally; pausing does not end or score it. Close hides the remote; show it again from the side panel.

## Local storage allowance

The extension requests `unlimitedStorage` so saved sessions, undo history, backups and queued server saves can exceed Chrome's default local-storage quota. Available disk space still limits storage. This permission does not add website access or delete existing data.

When upgrading after a quota error, export a fresh local backup before reloading the existing extension in place. Check the saved score and last recorded point before retrying: the point may already have been written locally even if queuing its server save failed. Then retry server sync and verify its confirmation. Do not uninstall the extension or clear its storage to resolve this error.

## Fast shot entry

After starting a rally, click the player’s Winner / Unforced / Forced outcome in the side panel. The end time is captured immediately. The common shot picker uses a stable 3×3 keyboard layout:

| Q · Smash | W · Volley | E · Víbora |
| --- | --- | --- |
| A · Bandeja | S · Groundstroke | D · Lob |
| 1 · Chiquita | 2 · Block | 3 · Bajada de pared |

Press a stroke key to select the shot, then Space to save it. Keyboard selection always waits for Space or Enter. With Quick save enabled, clicking a non-smash shot saves immediately; smashes still wait for a type selection and Space. Turn it off to select by click and save later. Opening Add details turns Quick save off so you can record side, assist, recovery, net cord or already-counted smash details. The preference persists on this device. More shots contains all remaining canonical shots. Ctrl/Cmd Enter also saves after a shot is selected. Shot shortcuts only apply while the picker is open and are ignored in input fields. Undo last action is available in the side panel.

## Catalogue and video connection

Use Sign in to Padel Labs in the extension account row. Choose Recent & upcoming or a calendar year (2020 onward), then Load tournaments. Search by name, city, country, level or date; disable Premier Padel only for FIP events. Select a tournament to load matches; search player names in any order, with or without accents, and narrow by draw and round. Select a match card, then Scout selected match. Only canonical linked matches with all four player names are available. Search filters do not switch the active session.

Open the replay tab, click the extension icon and Connect video. If the page reloads or replaces its player, Reconnect video rediscovers the player in the same tab. Finish or cancel an open rally first. Saved scores and rallies remain intact. Earlier bookmarks require their original playback session; their timestamps remain in exports.

Points, corrections and timestamps stay in this Chrome profile. Selecting another match restores its saved local session and requires connecting its video. New sessions start at 0–0 rather than the official score. Export JSON before uninstalling.

The remote uses an isolated script and Shadow DOM. Use theatre mode if native video-only fullscreen hides it. Scoring setup, server corrections, court-end changes, faults, undo and exports remain in the side panel. Server saves upload video-scouting sessions and calculated scores directly using the browser-managed operator session. No admin tab needs to stay open. The side panel only shows Saved to server after the API confirms the save. Offline changes stay in a durable outbox and retry when the connection is available. Sync now also queues previously saved local matches. Conflicting server revisions are never overwritten automatically. Load server copy restores a selected match, retains an exportable local backup and requires reconnecting its video; any unfinished remote rally is retained as cancelled. Official live scores remain separate.

Server rollout requires the operator_video_scouting_sessions migration and the admin video-scouting API release before the extension can save remotely.

Local simulated previews: serve this directory and open panel.html?demo for scouting or preview.html for the remote. These use in-memory sample data. Tests: node --test extensions/scouting-video-overlay/tests/*.test.mjs (UI tests use the repository’s jsdom dependency).

Open Video keyboard shortcuts in the side panel to assign each action: click its field, then press your key or key combination. Home (Inicio), Insert (Ins), Page Up and Page Down are supported. The field releases focus after a successful save so the next key press controls the video. Duplicate shortcuts are rejected. Backspace clears a binding; Reset shortcuts restores the defaults. Changes are saved on this device and update the video remote automatically. Typing in input fields does not trigger media shortcuts; the shot picker retains its letter and number keys.

Use Switch match to archive the current local session and choose another match. Selecting the same match later restores its records. Clear search cache removes only tournament/match lists. Reload matches fetches a fresh list for the chosen tournament. If your login expired, use Sign in to Padel Labs. Closing admin or restarting Chrome does not require loading tournaments again. Catalogue errors appear beside the search controls.

Start partway through the match: select the match, open the starting-score card, enter completed sets, current games/points and the server/near pair at the first rally you will scout, then Apply starting score. Earlier sets contribute to the scoreboard but never to shot statistics. The baseline is locked after the first recorded point, persists per session, and remains when undoing a scouting point.

Scoreboard now labels individual sets and includes the starting baseline. Match/game time follows video timestamps; seeded sessions show observation time unless earlier elapsed minutes are entered. Serve/pressure statistics reuse generated admin model/tracking code, including breaks, chances saved, holds, Star/set/match points and serve faults. Court controls flip near/far or swap each pair left/right. Undo last action restores up to 50 recent scouting edits per match, including baseline, side controls, faults and rally actions; legacy sessions can still undo a scored point.

The scoreboard marks the serving player and the pair with a break, set or match point. Star Point, tie-break and pressure moments appear below its rows. The serving player’s name is bold. These flags use the same admin pressure calculation as the statistics.

## Compact Direct controls

Coral buttons record points; lime starts rallies and marks active selections. Match/video setup, playback and detailed statistics stay in collapsible sections. The four player cards, timing, last saved event, Undo and server acknowledgement stay in the working area. Power and X3 attempts are separate: Q selects Smash, Z selects Power, X selects X3, 4 flags an X4 winner, and Enter saves. Clicking a stroke waits for Save by default. A finishing smash can reuse the last matching attempt in that rally, avoiding a second count; clear the reuse checkbox for a distinct attempt. Legacy untyped smashes remain unclassified.

The admin release must support `smash-types-v1` before typed records upload. Until then the durable local outbox retains all details and reports the pending server update. Deploy admin and web together when rolling out the new typed statistics. Review the isolated demo at panel.html?demo&focus.

VAR review flags the current rally without awarding a point or changing the video. You can toggle it in the workspace or finishing-shot dialog; it is saved with the rally, shown in bookmarks, and included in the completed public report. Undo restores the flag. Server uploads require `var-review-v1`.

Switch ends rotates the camera-facing player order diagonally. A player keeps their left/right playing role. Automatic game and tie-break changeovers use the same mapping; pair position overrides and Undo are preserved.

First fault, Double fault and VAR review are always visible directly beneath the rally button. Start a rally to enable First fault/VAR; Double fault enables after First fault.


## One-hand shot tracking
In the side panel, tap Q/W for far-left/far-right or A/S for near-left/near-right on each observed shot. Labels stay attached to court quadrants as players change ends. A short key press records on release; held-key repeats do not add shots. Hold a player key for 1.3 seconds, release it, then press W for winner, A for unforced error, or D for forced error. While holding a player key, press Z to count a Power smash attempt or X for an X3 attempt; this does not add a tap or award a point. Full-card feedback confirms local recording separately from server sync. The live summary includes current-rally taps, outcomes, typed attempts and inferred directions, and updates after Undo. Select the finishing stroke and press Space (Enter still works). These shortcuts apply in the side panel, not on the YouTube page.

Each tap stores the hitter, video timestamp and four-player court order. Consecutive opposite-pair hitters with unchanged court order infer cross-court or down-the-line. Same-pair sequences, position changes and the last tap remain unknown. Taps never award points; one scored point is one rally. Undo removes the last tap or restores the last scored point and its shot sequence. Finished reports show shot counts and inferred directions only for tracked, non-undone rallies. Old points retain their existing records and do not gain fabricated taps.

The admin API must advertise `rally-touches-v1` before tapped records upload; older servers are blocked with a visible pending-update message. Deploy admin and web from the merged release before updating the installed extension. No database migration is required: sequences live in the existing session document.

## Finish and verify
1. Save the last finishing stroke. Confirm the scoreboard says **Match finished** and the sets are correct.
2. Check the account row. If asked, use **Sign in to Padel Labs**. Waiting saves retry automatically.
3. Open **Server saves**, press **Sync now**, and wait for **Saved to server** with a recent save time. Retry or conflict means the save is incomplete; keep the local copy.
4. Choose **Export local backup**.
5. Open the related match on Padel Labs and check the scouting report. A mid-match starting score contributes to the score; statistics cover only observed points. Direction counts are inferred estimates.

The panel includes this checklist and opens it automatically when the scouting score finishes. Its completion message requires both a finished score and acknowledgement of the current session save.

During an active rally, press **1** for the first serve fault, then **2** for a double fault. Double fault records the point for the receiving pair. These keys ignore typing and held-key repeats, and retain their shot choices inside the finishing-stroke dialog.

## Point tags V2
Winner quick tags stay visible: **F** credits the teammate assist, **R** flags smash recovery, and **4** flags an X4 winner. X4 selects Power smash automatically; choose Space to save. A matching Power attempt can be reused, so it is not counted twice.

For a forced error, first choose the opponent with the **Q/W/A/S key shown for their current court position**, or select Not recorded to continue without credit. After attribution, letter keys select the finishing stroke as usual. Clicking an opponent lets you correct the credit. End changes update these player keys. No opponent credit is inferred automatically from taps.

**Ball touched the net** is a single toggle available for winners and errors. New points save the observed net touch without calling it lucky or unlucky. Historical lucky/unlucky records keep their original labels and also contribute to the net-touch total.

The live summary and admin insights show assists, forced errors created, smash-recovery winners and net touches. Point details, server documents and JSON/CSV exports preserve the attribution. Undo removes their counts with the point. These fields do not change V1 impact weights. Server uploads containing manual credits or net touches require **point-tags-v2** support; the local outbox retains them until that admin release is available. No database migration is required.

## Scouting progress
The slim top bar shows finishing-stroke coverage. Click it to expand recording details, forced-error attribution, rallies with shot taps and the current server acknowledgement. Double faults need no finishing stroke. Imported scores, unfinished rallies and undone points do not inflate observed coverage. Missing opponent attribution remains valid and does not lower the stroke-coverage bar. Milestones acknowledge 20, 50 or 100 observed points, the first observed set ending, and match completion; only a server-confirmed finished match says completed and synced. These are completeness indicators, not an accuracy rating, and Undo recalculates them.

## Court check-in and serving
Tick **On court** on each player card once. After all four confirmations, the check-in section and card checkboxes disappear. Completion survives reopening the panel, stays per match and follows each player through end changes. **Undo check-in** in Video, serving & scouting tools restores the last confirmation without undoing any scored point. The checklist stays on this device and does not affect statistics or block scouting. **Change** beside the serving name, below the timer, opens server selection between rallies. It uses the existing server correction, score replay, cloud save and score Undo. The serving player's name remains bold. Long instructional paragraphs have been removed from the active workspace; button shortcuts remain visible.

Each smash button displays that player's current court key: hold **player key + X** for X3, or **player key + Z** for Power. Count these during an open rally. Labels update when ends change.

For a smash-recovery winner, press **R**, then **Space**. No finishing stroke is required, and no smash attempt is added unless explicitly tagged X4. Recovery winners are excluded from the finishing-stroke coverage denominator. Untick recovery to choose a regular stroke.

## Recovery after moving the video
If an open rally becomes invalid after a seek, the workspace shows **Restart rally here**. Position the same video at the first serve, then restart, even while paused. It archives the unfinished attempt and opens a fresh rally at the new video position without changing recorded points or the score. Taps, faults and smash attempts from the discarded attempt are kept in the backup, not carried into the new observation. Undo restores the prior pending rally and removes the archive entry. Video replacement or an ended video still requires cancelling and reconnecting.

### Soft smash and sequential attempt keys
Tap Q/W/A/S to record a shot, then Z (Power), X (X3) or C (Soft) to classify that same latest shot. Repeating or correcting its type updates the one linked attempt and never adds another touch. Hold-player + Z/X/C and the card buttons still record standalone attempts when you are not tracking every shot. Hold 1.3 seconds → W/A/D still selects outcomes; in the finishing smash picker, Z/X/C selects the type and Space saves. Soft attempts and soft smash winners appear separately in live details and the saved admin report. Undo restores the prior classification. Server sync of Soft or linked attempts requires `soft-smash-v1`; older servers retain the local outbox until updated. No database migration is needed.

### Complete finishing-stroke keyboard
Every finishing stroke has a key in the shot dialog. Existing Q/W/E, A/S/D and 1/2/3 stay unchanged. Additional strokes: T Rulo, G Gancho, V Drop shot, B Half-volley, Shift+A Wall return, Shift+S Return, Shift+D Contrapared, 5 Serve, 6 Other. All keys stay on the left side of the keyboard. Small shortcut hints sit beside labels; all strokes remain visible. These keys apply only after an outcome is selected; player taps and winner/assist/recovery/fault keys retain their existing contexts. Space saves.

Player cards and the Live stats player column show country flags and rankings from the admin catalogue. The scoreboard stays unchanged. Missing country/ranking values are omitted. Reload a tournament’s matches to refresh profile data for an existing session; scoring and recorded points are retained. Demo rankings are illustrative.

### Compact playback controls
The main scouting workspace exposes −5s, play/pause, +5s, +10s and +30s in one row with visible shortcut badges and a 1× / 2× / 4× selector. Insert rewinds 5s, Home (Inicio) toggles playback, and Page Up advances 5s. Shift+L advances 10s, L advances 30s, and Shift+K cycles speed. Existing shortcut settings remain editable; a one-time update applies the three requested navigation keys and clears conflicting older assignments. Other custom bindings are retained.

Skipping and speed changes work between rallies; pause remains available during a rally. Starting or restarting a rally restores 1× and confirms that the player applied it before recording. Timing uses video timestamps: skipped waiting time remains in match/game duration, while each rally keeps its own start/end duration. Replays and live buffers remain limited to the broadcaster’s available seek window.


## Extension account and direct sync

Use **Sign in to Padel Labs** from the user icon in the header. Login opens the existing secure admin login in Chrome; Google, email link and password remain handled by admin. The extension reuses the HttpOnly operator session through host-permitted requests, never copies passwords or session cookies into its storage, and does not need an admin tab for catalogue reads or saves. Closing admin, browser restart and extension reload reconnect from that session; expiration requires signing in again. Account connectivity is separate from the server acknowledgement shown in Server saves.

Deploy admin with `/api/internal/scouting-extension/session` before installing this extension build. It issues a short-lived CSRF proof bound to the session user and requesting extension origin; saves still check a live operator session, server feature support and revision conflicts. Same-origin admin writes keep their existing protections. `AUTH_SECRET` is required (already used by admin Auth.js). No database migration or new credentials are needed. The extension requests host access only to `https://admin.padelnachos.com/*`. The durable local scouting records and outbox are preserved and retry after reconnecting; server conflicts still require review. Test real Chrome login, saving with all admin tabs closed, reload/restart, sign-out and offline recovery before rollout.

## Private matches and menu

Use the top-right **☰** menu for Find a match, Create private match, Saved scouting sessions, Keyboard shortcuts, and Account & sync. The menu stays visible while scrolling and pauses panel shortcuts while open. Match switching is unavailable during an unfinished rally; save or cancel that rally first.

Create match asks for four names grouped into two pairs. Existing players appear as suggestions; selecting one reuses its identity. Plain text creates a participant inside that private scouting match only, with no public player profile, match or tournament. Date, tournament label and video link are optional. Creation requires an operator login and server connection; a creation ID is saved before the request so a lost response can be retried without duplicate matches. The previous local session is archived before switching after confirmation. Resume local sessions offline, or refresh private server matches and open their saved scouting when connected.

Private sessions use the same scoring, stats, undo and report model. Their durable outbox routes to `manual-video-scouting`; canonical sessions retain `video-scouting`. Admin lists these at `/scouting/matches`; reports use `/scouting/manual/<id>/report`. JSON exports include private metadata. All private data stays in operator-only tables, unavailable to public/anonymous Supabase clients. These are admin-wide scouting records, not personal user profiles.

Rollout: apply `20261008120000_private_scouting_matches.sql` (two new private tables, no changes to existing sessions), deploy admin from merged main, back up extension storage, and install the extension update. Existing extension login must also be installed. No public-app release is required. Verify private creation, sync and report on the deployed service after rollout.

### Undo actions

Undo sits beside VAR review and remains available in the finishing-shot dialog. Click repeatedly or use Cmd+Z (Mac) / Ctrl+Z to walk back through recent actions, including a saved point, outcome selection, smash classification, shot tap, fault, rally start and court adjustments. The local history keeps the last 50 actions per match; older saved points can still be undone once there is no open rally. Scores and derived stats recalculate and queue the correction for server sync. The shortcut also works with the video remote visible, and leaves native text-field undo unchanged.

### Scouting menu

The hamburger menu holds match/video setup, saved sessions, video/court tools, keyboard shortcuts, rally bookmarks, detailed serve/pressure stats, account sync/backups, finish checklist and help. These open as menu views with Back/Close, without adding lower-page sections to the scouting workspace. An unfinished rally still blocks switching matches. Sync warnings and the finish action remain visible in live feedback; full JSON backups are available under Sync & backup.

The header’s thin lime line shows scouting quality without taking a separate row. Open **Scouting quality** from the menu for the breakdown, observation coverage and save status. The user icon opens **Sync & backup** and shows the connected account. **Open match report in admin** opens the selected official or private match’s report in a new tab; reports contain the last confirmed server copy, so sync waiting changes first.

Account icon: Google Material Icons Outlined, account_circle (Apache 2.0), https://github.com/google/material-design-icons.

## Match setup wizard

Find a match or Create private match in the header menu opens Match → Video → Court → Ready. Today is the default: canonical matches whose scheduled time falls between the operator device’s local midnight and the next midnight. No tournament-start-date guessing; undated matches are available through Other matches search. Search matches across players/tournaments; results are capped and the UI asks for a narrower query when capped. Only authenticated operators can access `/api/internal/scouting-catalog`.

Court suggestions use stored `players.side`, mirroring the far end relative to the camera. Missing or conflicting preferences are called out for manual confirmation. Swap either pair or switch ends diagonally. Country flags, country names and available rankings use stored profile metadata. No invented rankings or preferences.

Confirm the first server; the other team’s server may be “I don’t know yet”. It persists as an explicit setup flag. The engine blocks starting/restarting their service rally until confirmed, confirmation is undoable, and server validation rejects points recorded while that server is unresolved. Existing numeric serving order remains an internal replay placeholder only until confirmation. Existing saved sessions bypass fresh score setup and resume their records. Starting score and court settings commit together, before any recorded points.

Rollout requires the admin API update (`optional-server-v1`) before extension reload. Until supported, the durable sync queue retains the setup locally and retries; older servers cannot silently discard the unknown-server flag. No schema migration or public-app release. Back up extension storage before installation; this change does not erase or reset saved sessions.

### Direct entry and editable keys

- Leave **Rally taps** on for shot counting and 1.3-second player holds. Turn it off for immediate Q/W/A/S player selection on the court, then W Winner / A UE / D FE to open the shot picker; this preference is device-local.
- In the shot picker, **Esc** opens the outcome choices (W Winner, A UE, D FE). Choose the finishing stroke using the existing stroke keys.
- Errors from play require the previous opponent: **Enter/Space → opponent key → optional stroke → Space**. Double faults retain their separate flow. UE attribution never creates forced-error credit. Esc moves back one step; Cancel abandons only the selected outcome.
- With direct entry, player key then Z/X/C (while the player card is highlighted) records a Power/X3/Soft attempt only and returns to the rally.
- Click **Edit shortcuts**, choose an action and press a new key. Clicking a visible shortcut badge also opens its editor. Assignments save immediately on this device. Same-step conflicts and video-key conflicts are rejected. Player keys remain attached to court quadrants after switching ends. Tab and Enter remain navigation keys. Escape cancels key capture. Use Reset scouting keys to restore defaults.
- Video shortcut badges open the existing video-key settings. Scouting keyboard shortcuts require focus in the extension panel; video keys also work in the connected video tab.
- New `previousPlayer` and optional `previousShot` fields survive session validation, timeline and JSON/CSV export. Legacy sessions need no backfill. Deploy the companion admin validation/export update **before installing this extension version**, so older server code does not strip new fields. No database migration is required.

### Compact stroke controls

Half volley and Serve are hidden from new stroke selection; saved historical strokes remain valid. Wall return uses 5, Return 6 and Other 0. Outside-court recovery (7) sits alongside X4 winner (4), uses the existing recovery flag and still allows a finishing stroke. Power/X3/Soft attempts and smash types default to F1/F2/F3; custom device assignments remain editable.

### Match dates and operator time

The onboarding date filter includes Today, Yesterday (local calendar day) and Other matches. Completed cards show recorded set scores and duration when supplied by admin, otherwise explicit unavailable labels. Scouting time is wall-clock operator time from the first rally, independent of video speed or seeking. Pause clock excludes breaks; hidden/closed panels and heartbeat gaps over 30 seconds are excluded. Totals checkpoint every 15 seconds and on scoring/pause, remain per match, and travel in server documents/backups. A sudden browser crash can lose up to the last checkpoint interval. Existing sessions start measuring from this update; prior working time is not reconstructed. The closing wizard compares this total with recorded match duration. Deploy the admin catalog/validation update before installing.

### Return errors and missed broadcast play

Unforced error + Return automatically records the current confirmed opponent server as `previousPlayer` and `serve` as `previousShot`. It saves with the usual Space confirmation and does not award forced-error credit. A missing/unconfirmed or same-team server falls back to the existing previous-opponent selection. Changing the finishing stroke removes the automatic shortcut.

Scoreboard → Adjust score offers +1 for each pair and Enter current score. Added points are unclassified team points, with no player outcome or stroke; the existing scoring rules advance games, sets and service. Exact current-score corrections change the scoreboard without reconstructing the missing point sequence. Enter current score accepts an ongoing match; +1 can complete a match. The latest adjustment can be undone, including a match-ending added point. Finish or cancel an unfinished rally before using these controls. Corrections persist with their position in the session and video time when available, and reports are marked partial. Deploy admin support for `score-corrections-v1` before installing; the outbox refuses to upload these records to older servers. No migration is required.

The stroke picker uses compact keyboard rows with coral overheads, lime defense and teal net shots. Unused keys and the legend are omitted. Winner tags and net touch share the keyboard, and Contrapared has a separate clickable Shift+D control under Lob. Remapped shortcut labels remain visible; use Edit shortcuts to change assignments. Smash types appear only after selecting Smash.

### Compact scouting controls
- Use the `+` beside either pair's score for one missed, unclassified point (between rallies). Menu → Adjust score retains exact-score entry.
- Rally taps and Edit shortcuts are under Menu → Keyboard shortcuts.
- Player cards retain flags and rankings; totals are in Live stats, including Smash W (smash winners).
- Attempt buttons follow the navigation-key order: Power (F1), X3 (F2), Soft (F3).
- Default Undo is Left Arrow; Ctrl/Cmd+Z remains an alias unless Undo is remapped. Backspace goes back in point selection; Shift+Backspace cancels the selection without using fullscreen Escape. These scouting shortcuts work with the panel focused.

- Compact media row keeps −5s, Play/Pause, +5s and speed visible; More (⋯) contains +10s, +30s and the playback status. Keyboard shortcuts remain active when More is closed.

### Coach observations and court-only onboarding

The court wizard confirms arrivals and positions; it no longer asks for servers. On the scoring screen, the first server must be chosen before a rally starts, and the other pair is prompted on its first service game. Each new set repeats confirmation separately for games 1 and 2 while preserving the serving team order.

Menu → Coaches allows one confirmed coach per team, combining canonical DB suggestions from both players, or an explicit “I don’t know”. Unreviewed teams remain null. Confirmations belong to this scouting session, can be edited at any time, and do not modify permanent player-coach relationships. The two entries in `setup.coaches` follow the match roster’s pair order (not court ends); each contains status and at most one coach ID/name snapshot. These survive backup, server sync, reload and Undo.

Deploy admin support for `match-setup-v2` and the authenticated `/api/internal/scouting-coaches` lookup before installing this update. No database migration is required; observations use the existing private session document. Sync retains the full local record until server capability is confirmed. Demo coach suggestions use a read-only DB snapshot dated 2026-10-10; they are not confirmations of attendance.

Smash effectiveness: direct smash winners plus immediately following opponent forced/unforced errors with previousShot=smash, divided by attempts. The previous player must be explicitly recorded. Reuses a same-player attempt in the current rally; absent a tapped attempt, that explicit stroke supplies one attempt. Counts at most one successful attempt per point. Direct winners and error classifications remain unchanged. Derived stats replay existing records; missing historical previous-stroke attribution is not guessed.

### Responsive local recording

Local saves use an atomic index plus changed top-level fields under `scoutingVideo:fields:v1:*`. The original `scoutingVideo` snapshot is retained as a migration backup; it is not the current record after migration. All extension readers use `local-store.mjs`. Do not downgrade to a reader that only knows the legacy key without exporting the current backup first.

Actions still acknowledge a durable local write before reporting success. Server payload preparation is deferred off the recording queue; the retry alarm recovers current and saved sessions after a worker restart. Outcome selection opens an editable local draft immediately, while authoritative video validation completes. Failed preparation prevents a queued save from recording the wrong outcome.

In rally-tap mode, one tap by a receiving player followed by Unforced preselects Return. This requires a confirmed opposing server. Space confirms the return and previous Serve attribution; the operator can change the finishing stroke. Multiple taps, serving-team taps, and unknown servers do not trigger the suggestion.


### Scouting quality v1

Operational quality of saved observations, not video-verified accuracy: 45% required-field completeness, 35% consistency, 20% score reconciliation. High ≥90, Medium 70–89, Low <70; no observations means Not rated. Pro and Expert share core criteria. Optional previous strokes, touches, speed, Undo and sync status do not affect the score. Coverage and unknown score gaps are shown separately.

Confirm **Score matches the broadcast** between rallies. This checkpoint is saved in the session, survives export/sync, and becomes stale after score or point changes. Admin cards also reconcile completed scores with available official final sets. Ratings remain provisional without reconciliation or with fewer than ten observed points. All remain Not reviewed against video.

Deploy admin support for `quality-checkpoint-v1` before distributing the updated extension. Older servers cannot silently discard score confirmations; confirmed sessions remain in the local outbox until support is available. No database migration is needed: the checkpoint lives in the existing session document.

### Scouting quality v1.1 · Expert sequences

Each newly started rally saves Pro or Expert mode. Admin card headers show the mode and quality. Mixed matches retain both modes; legacy records with taps show Expert (inferred), while untapped legacy records show Mode unknown.

Expert consistency allocates half of the 35% consistency weight to record checks and half to rally sequences. Each eligible Expert rally has equal weight: all adjacent taps must alternate teams. A same-player repetition or a teammate-to-teammate sequence makes that rally inconsistent. Show invalid transition count separately. Double faults require no sequence; a single-tap return error is valid. Other Expert rallies with fewer than two taps remain unassessed, reduce the sequence component, and make quality provisional. Only saved active rallies count; Undo and cancelled rallies are excluded. Mixed matches apply sequence weight proportional to their eligible Expert points. Pro retains full record-consistency weight. Scores use one decimal to make deductions visible.

Require `scouting-mode-v1` server support before uploading mode-tagged rallies. v1.1 measures structural plausibility, not event accuracy: an alternating sequence can still omit two shots or identify the wrong player.

## Smart scouting defaults

Expert mode preselects Assist on a winner only when the last three taps are the teammate, an opponent, and the finisher. When capture starts with the return, two taps (opposing returner → server’s partner winning) also suggest an assist for the confirmed server. Unknown servers and winners by the server do not qualify. Review or untick Assist before confirming; Pro mode keeps manual attribution. The existing 50/50 impact split remains unchanged. Historical saved assists are not recalculated.

F1 records Power, F2 records X3 and F3 records Soft for the selected/last tapped player. Custom shortcuts remain respected. A final recorded smash preselects Smash and its recorded type and reuses the attempt, so Space confirms without double counting. Later touches prevent reuse as a finishing-shot default.

Expand Outside-court recovery attempt in point confirmation and select anyone who attempted a retrieval, including failed attempts. The player markers persist with the point, appear in Video review filters and CSV exports, and carry no extra impact credit. The existing outside-recovery winner tag is separate.

Smash-recovery winners credit the preceding opponent with one smash attempt. The recovery picker defaults to the rival pair's latest recorded smash in the rally, and refreshes that default if an attempt finishes saving after the dialog opens (an explicit choice is kept). When the rival's previous stroke is then tagged Smash, **Use last smash** is preselected whenever that rival already has an attempt; choose **New smash** only for a distinct hit. A recovery and a previous-stroke Smash by the same rival always save as one attempt. Expert taps identify the preceding hitter and reuse an attempt linked to that exact touch; earlier smashes stay separate. Without an identifiable hitter, choose the opponent and either a recorded attempt or a missing attempt. This adds no smash winner or extra impact credit to the opponent.


### Sync recovery and visible save status

The header distinguishes saved on this device, waiting to sync, syncing, confirmed server saves (with point count), and conflicts. Video disconnection no longer prevents panel state and save status from refreshing. A finished score alone does not indicate a server save.

**Recheck server copy** re-reads a conflicted record. Identical records are acknowledged without a write; different records remain in conflict. **Resolve conflict** / **Review server copy** show both point counts, set scores, completion states and the server timestamp. The scouting clock pauses while comparing; resume it to continue scouting. Choose explicitly which copy should replace the other. There is no automatic merge or largest-point-count overwrite.

Every replacement first stores both documents in `chrome.storage.local` under `videoScoutingRecovery:<review token>`. **Export local backup** includes these in `recoveryCopies`. Failure to write the backup blocks replacement. Local changes invalidate the review; server changes invalidate the review or are rejected by the API's revision compare-and-swap. Lost upload responses retain the normal idempotent retry behavior. Recovery uses existing authenticated endpoints and requires no database migration.

Validation: `node --test extensions/scouting-video-overlay/tests/{cloud,sync-recovery,sync-ui,reconnect,closing,scouting-progress}.test.mjs`.

## Scout 0.2.23 · Optional LabVision Ultra observations

The final and previous pickers accept forehand or backhand. Click a selected side to clear it. Choose a side before a stroke with Quick save on. Expert starts with the return. Tap each hitter and use the existing pair swaps during play. At point close, expand LabVision Ultra to label the serve, earlier contacts, confidence, evidence, position changes, lets or measured movement. When an earlier smash already exists, reuse the attempt or explicitly select a new one. The two added buttons for Serve and Half-volley leave keyboard bindings unchanged.

The optional versioned rally observations require contact-observations-v1. The admin report shows side coverage and a per-point contact log under Points & shots. Measured speed is one-second displacement in km/h, independent of automatic tracking. Full exports preserve the original observations. This update needs no database migration. Update the admin first, then the unpacked extension. Preserve its existing profile and saved work.

## Scout 0.2.24 · LabVision Ultra 1.3

The optional Serve & return section records live serve placement, depth, body pressure, side glass, fault reasons and details of the first reply. Leave unobserved values blank. Only record both bounce coordinates when the court is calibrated. A double fault accepts fault reasons only. Existing 1.2 observations remain readable.

## Scout 0.2.25 · Reviewed net-post rulings

The shared scorer can replay a reviewed Ultra 1.4 net-post ruling. The point goes to the opposing pair, and the final legal stroke stays tied to its original hitter and time. The ruling adds no shot, winner, assist or personal error. Use the reviewed Ultra import for this call. Quick-entry controls stay unchanged.
