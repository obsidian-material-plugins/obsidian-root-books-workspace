# Quartz Workspace Sync repository contract

Detailed agent-only instructions live under `.github/instructions/`.

Keep the published Obsidian manifest ID `root-books-workspace` stable. The
repository and npm package remain `obsidian-root-books-workspace`; the display
name is Quartz Workspace Sync.

The preferred local checkout folder is `obsidian-quartz-workspace-sync`. This is
separate from the published GitHub/npm identities above. Book Settings is the
standalone book companion; its existing manifest ID remains `book-workspace`.

Treat the Community Directory's GitHub repository mapping as release-critical.
Do not rename or transfer this repository until a Directory administrator has
confirmed the matching location update; GitHub redirects are not sufficient
for automated release and branch reviews.

Before editing, read:

1. `.github/instructions/repository.instructions.md`
2. `.github/instructions/architecture.instructions.md`
3. `.github/instructions/ecosystem.instructions.md`
4. `.github/instructions/verification.instructions.md`

Property actions use separate intents: `PropertyPreferences` saves a preference,
the organizer arranges existing blocks, and `GlobalDefaultsController` applies
only an explicitly reviewed insertion. Turning automation on writes no note.
Focus-out automation requires a later actual recognized-property edit, scoped to
its own window/note; position/order cancels queued completion and never fills.
Exclude exercise source from property writes/cues. Preserve raw authored bytes
and current-source/location/descriptor guards. Close/unload fences prevent new
writes while already-started operations drain.

Property labels use one Material Plugins settings disclosure with visible QWS
presenter attribution, plus key information controls. Keep scope/owner contract/
reviewed implementations in details. Recognition ignores the position preference;
never draw group dividers or repeated tags beneath values. Preserve unchanged
owned nodes, open state and native focus across refreshes.

Presentation bundles the pinned archive under `vendor/`; preserve provenance and
licence. Edit `src/styles.css`, build the generated release CSS, then run
`npm run check:standalone` for an isolated offline full check/build and exact
asset comparison. No sibling source imports or extra runtime UI plugin.

Keep native task pages indexed for Settings search. Polling/adoption updates
metadata in place; it must not rebuild a focused form. Watch audit receipts reject
old profiles and stopped instances. Return navigation restores the native page
and action after its opening transition. Catalog consumers share the validated
session snapshot and report refresh freshness separately from publication dates.

Watch/profile writes belong to WatchProfileController. Review file sources and
destinations, recheck exact bytes before each write, serialize operations and drain
started work. Stop/reset keeps a bounded current recovery record; restore only
against its exact result. Never turn malformed profiles into empty data or replace
an existing watch from Add. Keep polling outside focused editor drafts and update
only owned status/value nodes. Expected controls edit expectations, never live data.

Keep `README.md` and `CHANGELOG.md` human-facing. Temporary resumable work
belongs under `.github/tasks/` and must be removed after its durable findings
have been incorporated into the canonical instructions and documentation.
