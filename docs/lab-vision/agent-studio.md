# Agent Studio

Open [Agent Studio](https://admin.padellabs.tech/agent-studio) from Workspace with an operator account. Vision, Hub and Admin each have an independent configuration. This release runs only in the Admin playground. Saving a version has no effect on existing production chat clients.

## Try a change

1. Choose Vision and open Context. Paste a synthetic observation such as “Three of five criteria were visible. Contact was obscured.”
2. Ask “How many criteria could you assess and what was missing?” Open Trace and check the tool decision, the passages returned, the input to the coach and the release check. Replay shows the recorded events. It incurs no additional model calls.
3. Change Session context from Always include to Off and select Rerun last. The last exchange is replaced. Prior turns can still supply context. Set recent turns to zero or start a new session for a fresh test.
4. Under Knowledge, add a reference or import a UTF-8 text or Markdown file. Pin short references to include them in every reply. Search uses case- and accent-insensitive keyword overlap with titles and text. It can miss synonyms. Check retrieved excerpts before relying on the result.
5. Under Guardrails, add a blocked phrase and try a matching message. It should stop with zero tokens. Turn on the citation requirement to block unsupported source IDs and answers with no citations. A valid ID confirms which passage was available. Review its meaning yourself.
6. Save a version when satisfied. To roll back, open an earlier draft in Versions, test it and save a new version. A concurrent update requires reloading the latest configuration.

## Data and access

Use approved test data only. Admin sends selected context and instructions to the configured model API. Model requests use `store: false`. Use the organization's provider data policy for retention requirements. A run can make two billable calls, one for selecting read-only tools and one for the answer. Runs are rate limited per operator per server process.

The browser holds the session and trace in memory. The service stores shared configuration snapshots, including document text, in `agent_studio.versions`. Deleting a document from a draft leaves older revisions intact. The UI lists the last 30 revisions. Preferences are saved independently per operator and profile in `agent_studio.preferences`. Clear the preference text and save to delete it. Disabling recall leaves it stored. Private model reasoning is never requested or displayed.

## Server integration

Apply `supabase/migrations/20261218150000_agent_studio.sql` as the Admin database owner. The server uses `OPENAI_API_KEY` and an optional comma-separated model allowlist in `AGENT_STUDIO_MODELS`. The default list uses `OPENAI_MODEL`, `gpt-4.1-mini` and `gpt-4.1`. Verify structured output support and access before adding an ID. The first entry is the starter model. Removing a model disables runs using it until another is selected.

The same-origin operator route `POST /api/internal/agent-studio` accepts load, save, memory and run actions. The operator may supply draft settings to run. Omitting them uses the latest saved profile or its starter settings. The endpoint returns diagnostic details including private context. Keep it restricted to Admin.

For a new client, add an authenticated server adapter. Bind the profile, approved revision, user and tenant on the server. Authorize evidence and history before calling `runAgent`. Keep application memory separate from operator preferences. Return just the answer and authorized citations. Never expose the operator trace to a public client.

For a self-hosted model, implement the typed plan and reply methods in `src/lib/agent-studio/provider.ts`. Register the provider in server configuration and update readiness, model routing and the provider label in Admin. Keep URLs and credentials server-controlled. Validate structured responses, honor cancellation and run the guardrail and retrieval tests against the new adapter before use.
