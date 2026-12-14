# Local weekly winner celebration

Open `/play` while signed in with Play access. In development, the Predict entry flow reads confirmed awards from `.local/play-weekly-awards.json`. The file is ignored by Git and is never read in production. No database migration or production write is involved.

The file is an array of records with these fields:

| Field | Value |
| --- | --- |
| `id` | Stable, unique award identifier |
| `status` | `confirmed` |
| `weekStart` | The week's Monday, `YYYY-MM-DD`, Europe/Madrid |
| `winnerUserId` | Confirmed winner's real profile UUID |
| `prize` | Exact prize copy, `{ "en": "…", "pt": "…" }`; English required, other supported locales optional |
| `winningReason` | Confirmed explanation of how the award was won, using the same locale mapping |
| `firstChampion` | Whether this is the first official champion |
| `closedAt` | Optional ISO timestamp extending the week through delayed final settlement |
| `animationPreview` | Labels a local visual preview and suppresses the final-standings link |

Use only confirmed award details. A leaderboard leader alone is not proof of prize eligibility or an awarded prize. Empty or absent configuration displays the normal leaderboard. Drafts, incomplete records, unfinished weeks, conflicting winners, and identities outside Play membership do not produce a celebration.

The entry announcement uses the latest completed confirmed award, including its dates. It is independent of the selected leaderboard period or market tab.

The winner's name comes from their real profile and their full character comes from the existing member wardrobe API. The award is independent of simulation standings. Dismissal is remembered once per award and signed-in viewer in this browser, with an in-memory fallback when storage is blocked. There are no replay or reopen controls. Reduced-motion behavior remains supported. The announcement waits until onboarding and other active dialogs are clear. A visit that shows the celebration suppresses automatic settled-results popups for the rest of that Predict page visit; it does not mark settlement notifications as read or change the quick-start guide.

`/celebration-preview` is a development-only design sandbox for the configured award. It follows the same one-time dismissal behavior, using its own preview viewer key.

Validation: `npx vitest run src/lib/__tests__/play-weekly-award.test.ts src/app/api/play/weekly-award/route.test.ts`.

Local preview checkout: `/Volumes/Crucial/dev/padel-celebration-current`, based on `575bae714` (the live web version verified on 2026-12-02). Start with `npm run dev:safe`; open `http://localhost:3012/pt/play?view=leaders`. The local configuration uses Eric Ortega and the user-confirmed €50 Amazon voucher.

## Popup update

The confirmed local prize is a €50 Amazon voucher. The local award can now specify `artwork` (a PNG under `/play/celebrations/`) and translated `nextEvent` copy. Current copy: “Next up: Premier Finals”. The generated character-and-voucher illustration replaces the saved wardrobe only for this configured award.

The weekly screen opens a native modal dialog, with Escape dismissal, focus restoration, background scroll lock and an explicit results button. Once dismissed, it leaves no trigger or replay action in the UI. The card uses viewport-relative height and shrinks the character on short screens. Extreme zoom can still scroll the dialog for accessibility. `/celebration-preview` is development-only and previews the configured award using the profile's real display name; it never grants access to the protected Play APIs.

Artwork: `public/play/celebrations/eric-amazon-50-v1.png`. Generated using the built-in ImageGen tool with `public/play/avatars/a01-local/characters/face-06.png` as the identity reference and transparency enabled.

Prompt: Use case: identity-preserve / compositing. Create a polished transparent PNG hero illustration for a Padel Nachos winner popup. Reference image is the EXACT character to preserve: friendly stylized 3D male padel player with brown curly hair, beard, white sports shirt with orange trim, charcoal shorts, white sneakers and black padel racket. Preserve identity and rendering style. Show the complete character, smiling proudly, holding a large Amazon gift voucher in his free hand at chest height, with the racket in the other hand. Voucher is charcoal black with crisp white text 'amazon' and '50 €', small recognizable orange smile arrow. Card clearly readable at mobile size. Character and card together as one cohesive isolated cutout, centered compact composition, full body and feet visible, no empty padding. No podium, no yellow circle, no yellow backdrop, no glow, no ground, no scenery, no extra text, no codes, no watermark. Background genuinely transparent with clean alpha edges.

## Invite-style refinement

The celebration now follows the invite experience: forest background, lime top edge, brand header, winner headline above the centered artwork and a single full-width results action. Mobile uses the same bottom-sheet placement and shared `useSwipeDownToClose` gesture. A 44px top close button, backdrop click, Escape and the results action dismiss the sheet; focus returns to the opener. The generated voucher artwork is unchanged. Verified no overflow at 390×844, 320×568 and 844×390.

For a completed week the leaderboard crowns only the confirmed winner. Simulated players and the order of the friends list do not determine the prize.

## Production release

`src/lib/confirmed-weekly-awards.ts` contains the versioned production awards. Each award has a separate dismissal key. The server looks up the confirmed winner’s display name in `profiles`, matching the public Predict account check. Players who joined after the invite period may have no `play_access` row. `readWeeklyAwards()` reads it in production without touching local files. The development file can override it locally. The production audience is signed-in users with a profile entering Predict, while the `play_enabled` flag is enabled. The celebration waits until onboarding and active dialogs are clear. This is an in-app announcement, not a push notification. Dismissal is browser-local, scoped by award and viewer. The Mexico extension is already handled by the current production leaderboard implementation.
