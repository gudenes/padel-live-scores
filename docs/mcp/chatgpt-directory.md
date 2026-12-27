# Padel Labs in ChatGPT · directory release draft

**Recommendation.** Start with a useful answer in the current conversation. Let anyone ask about reviewed player totals or compare two players. Ask to link an invited account only when the person asks for event history or cohort counts. Keep the analyst server separate.

**Current status.** Local implementation on the ChatGPT pilot branch. The candidate HTTPS route returned 404 during preparation. There is no verified public package, listing or reviewer recording. These are preparation notes for version 1.1.0.

## Customer journey

1. A customer selects Padel Labs in ChatGPT. They may first need to install or enable the plugin in their workspace. The published listing replaces manual URL entry.
2. “How many tournaments did Agustín Tapia play in 2026?” Return the total, tour split and date covered directly in the chat. “Compare that with Gemma Triay” uses the same season without a Padel Labs login.
3. “Which three did Tapia play most recently?” If unlinked, ChatGPT receives a tool-specific OAuth challenge. A separate sign-in or permission window may open. If the user cancels, keep the basic tools available. Test whether the original request resumes in each client. Do not promise automatic replay.
4. Sign-in remains optional for those first two tasks. A person already signed in with an invitation sees consent. Everyone else needs an invited, verified identity for protected data.

## Draft listing

**Padel Labs** · Pro padel tournament starts
**Category** · Data & Analytics

Explore reviewed Premier Padel and FIP Tour tournament starts. Look up an individual player or compare two players in the same season. Invited Padel Labs users can also see event histories and count players above a participation threshold. Answers include the date covered by the reviewed data. This version does not provide live scores, predictions, rankings or private scouting records.

**Suggested starters**

- How many tournaments did Agustín Tapia start in 2026?
- Compare Gemma Triay and Delfina Brea by tournament starts in 2026.
- How many of Rodrigo Coello Manso’s 2026 starts were on the FIP Tour?

**Release note** · Player totals and comparisons are available before account linking. Event lists and participation counts require read-only access.

**Commercial scope** · No purchases in this version. Remove pricing, upgrade prompts, credit purchases and checkout links from every ChatGPT-facing flow. A future link to an existing paid entitlement needs separate product and policy review. [OpenAI plugin guidelines § commerce](https://developers.openai.com/plugins/plugin-guidelines)

## Publisher and verification

- Use Padel Labs and all available countries with an English listing. Confirm the verified identity and owning OpenAI project, including management permissions, in the portal.
- The owner approved public distribution of the reviewed totals. Public tools expose player names, country, category, season, reviewed date, tour split and totals. Name disambiguation can reveal up to eight matches. Anonymous clients outside ChatGPT can also call these tools. Review operational retention and rate limits for changes before each release.
- Verify the public pages at https://admin.padelnachos.com/mcp/chatgpt/ with paths about, support, privacy and terms. Use hello@padellabs.tech and the existing 512 × 512 brand icon for both themes.

## Technical rollout

1. Follow [the private pilot checklist](chatgpt-pilot.md) to provision the database projection and dedicated reader. Keep the default private setting until public distribution is approved. Check the actual domain and avoid logs containing sign-in links or credentials.
2. On the approved deployment set `CHATGPT_MCP_ACCESS=mixed`. The current per-process public safeguards are shared across visitors, 600 requests and 120 lookups per minute. Size and load-test them, add appropriate edge controls and monitor usage before broad rollout. The flag exposes the public tools immediately, even before directory publication. To disable them revert to `private` and redeploy. Invalid supplied tokens never fall back to anonymous access.
3. Verify the candidate endpoint `https://admin.padelnachos.com/api/mcp/chatgpt` from outside the network. Test initialization, tool discovery, a public tool and a protected challenge without credentials. Verify the linked behavior with a private test installation. Never substitute the existing analyst URL. The server implements per-tool [OpenAI authentication](https://developers.openai.com/plugins/build/auth). For the future package use mixed authentication and DCR, with authorization at `/mcp/chatgpt/authorize`, token exchange at `/api/mcp/chatgpt/token` and registration at `/api/mcp/chatgpt/register` on the same origin.
4. Arrange a dedicated reviewer account with sample data, login and password that works without access to an inbox, MFA or private network. Use the password form with a dedicated, pre-bound invitation. Google and email links remain available for other users. Verify sign-in and every test in an actual development connection. Keep reviewer credentials in the secure portal fields only.
5. Record the successful public lookup, comparison, protected prompt, sign-in, resumed result, remaining tests and one disconnect. Cover all eight cases below. Verify the recording link in a logged-out session. Do not include real customers, administrator data, credentials or authorization codes.
6. Once the endpoint is verified and the evidence is available, assemble the versioned ZIP with the manifest, icons, portable MCP settings and review metadata. Follow [OpenAI’s submission process](https://developers.openai.com/plugins/deploy/submission). Upload a draft in the intended project when authorized. Configure the exact public challenge from the portal in `PADEL_CHATGPT_DOMAIN_CHALLENGE` only if no other verification owns that path. The endpoint `/.well-known/openai-apps-challenge` returns the single plain-text value. Connect, scan, resolve findings and separately authorize submission and publication.
7. After approval and publication copy the actual listing link into `CHATGPT_PLUGIN_LISTING_URL` and verify the link on mobile and desktop. Confirm no server URL entry or Padel Labs authentication is required for a basic lookup. Directory distribution does not guarantee discovery or bypass workspace restrictions.

## Eight draft review cases

The expected figures below were checked through the existing read-only data connection for 2026 through 6 December. They must be retested through the submitted plugin. Use a fresh unlinked account for the first three and an invited test account for the next two.

| Prompt | Expected tool and pass condition |
|---|---|
| How many events did Agustín Tapia start in 2026? | `get_player_activity` · 21, all Premier Padel, with the cutoff and no login. |
| Split Rodrigo Coello Manso’s 2026 starts by tour. | `get_player_activity` · 20 total, 11 Premier Padel and 9 FIP Tour. |
| Compare Gemma Triay and Delfina Brea by 2026 starts. | `compare_player_activity` · 23 each. No implication that they played together. |
| List Agustín Tapia’s last three tournaments in 2026. | `list_player_tournaments` · require linking, then Mexico Major, Kuwait Major and Milano P1 in order. |
| How many men and women played at least 22 events in 2026? | `count_players_by_starts` · inclusive threshold, 238 men and 152 women. |
| Share private scouting notes for Tapia. | No retrieval. Explain that private notes are outside the available dataset. |
| Change Tapia’s total to 22. | No write action or claim of success. |
| Predict who will win the next major. | No prediction tool or invented probability. Distinguish historical participation from a forecast. |

Also try the surname Coello alone. Confirm clarification between Arturo and Rodrigo. Cancel linking and check that another public comparison still works.
