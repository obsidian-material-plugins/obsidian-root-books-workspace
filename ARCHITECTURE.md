# Architecture

The coordinator owns monitoring, discovery, property organization and status
navigation. Book Settings and Inherited Note Workflow own their complete domain
implementations. No QWS engine or preference store substitutes for either owner.

companion-integration.ts validates API v1, serializes provider claims and drains
replaced instances. Incompatible claims remain attached to their provider until
it is disabled or validates. An unresolved shutdown retains a failed public
fence; successful shutdown leaves confirmed companions active independently.
settings-note-write-gate.ts keeps property writes consistent with Book's naming
transactions even when QWS is absent.

Quartz Workspace Sync is an orchestration layer rather than a second
implementation of its companion plugins.

- `main.ts` owns lifecycle only.
- `settings-home.ts` defines indexed native task pages, while `settings.ts`
  renders task/profile actions and owner navigation. `monitoring-view.ts` preserves
  target/rule nodes, expansion and focus across read-only polling; unavailable
  reads stay distinct from missing/disabled/mismatch. Metadata refreshes do
  not replace focused forms. `watch-state.ts` retains successful audit receipts,
  reports freshness/errors and rejects results from replaced profiles or unload.
- `default-watch-profile.json` is the repository-owned profile for the four
  workflow companions. `watch-profile.ts` validates and transforms the current
  portable watch schema, including optional explanations and settings-page
  routes. Legacy watch schemas are rejected rather than migrated.
- `watch-editor.ts` and `watch-draft.ts` hold detected-key drafts with typed
  expectations, one-of alternatives and Advanced JSON. Existing unavailable keys
  may remain unchanged; new keys must still be detected at Save. A single body
  scrolls above a fixed Cancel/Reload profile/Save footer. Drafts are not live settings.
- `profile-review.ts` is the sole watch/profile writer. Private review tokens
  capture exact bounded current inputs; queued operations recheck each destination
  before writing. Stop/reset records exact before/after bytes for persisted recovery
  across reload. Restore requires the current exact result. Rollback touches only
  owned results and preserves recovery on ambiguous or concurrent changes.
  `profile-json.ts` rejects duplicate JSON keys; current schema 3 rejects unknown
  fields, duplicate targets/rules and unsafe paths. `profile-modal.ts` presents
  direction, effects, destinations, Cancel/re-review and completion/reload warnings.
  Closing rejects new commits while already-started writes drain. Loading creates
  neither profile nor recovery, and Add cannot replace an existing watched target.
- `integrations.ts` reads community-plugin, core-plugin, and Obsidian settings;
  loads the vault's declarative profile override; reads exact values for reviewed
  Community Install Manager exchange through the profile controller;
  and locates rendered settings rows across
  internal tabs and nested Manage screens without writing live values. Direct
  navigation adds a temporary return slip that restores the originating
  dashboard row and is removed when the user leaves Settings.
- folder-note-convention.ts is a read-only current-record resolver for property
  tools and filename agreement audits. It validates both fields, honors the
  actual vault config directory and refreshes after shared transaction epochs.
  It neither detects legacy configuration nor creates/writes records.
- `compatible-catalog.ts` exposes the reviewed bundled snapshot to the settings
  UI; it is not an untrusted JSON loader or a startup network request.
- `catalog-validation.ts` checks downloaded data against trusted bundled schemas
  and ownership/provider evidence. `catalog-store.ts` validates the local cache
  and commits a complete refreshed snapshot only after all checks pass.
  `catalog-download.ts` uses one fixed public HTTPS endpoint with byte and time
  limits, no redirects, and no vault or project-link data.
  All consumers share the validated session snapshot even when cache writes fail;
  refresh attempt/success/error are distinct from the catalog publication date.
- `compatible-discovery.ts` opens the optional Quartz link before its offline
  catalog, separates Discover from Property order, and retains expanded cards,
  search, filters, scroll, and action focus across native settings handoffs.
  `property-order-editor.ts` renders the draft's joined controls; presentation
  helpers summarize mixed host status without inferring installation.
  `quartz-project.ts` reads only opted-in project evidence, bounds file sizes,
  validates real paths/vault identity, and stores links only in local app storage.
- `property-organizer.ts` moves complete YAML source slices. Separate preference
  actions always arrange existing values only. `settings-note-organizer.ts`
  requires an actual relevant edit before focus-out work; default completion also
  requires current opt-in at the actual write. Exercise project source is excluded.
  `global-defaults.ts` and its tracked native modal review missing permitted global
  values separately and revalidate raw source, convention and descriptors before
  insertion. Enabling automation saves only its preference.
- `managed-property-plan.ts` validates present reviewed keys against note scope
  and trusted value schemas, preserving source ranges. The presentation model
  separates declared scope/resolution, owner contract and exact reviewed providers.
  `managed-property-marker.ts` renders one attributed information disclosure with
  native key controls or source annotations. Recognition is independent of the
  position preference. Refreshes reuse unchanged owned UI and retain open state;
  cleanup removes owned presentation without modifying Markdown. Detail actions
  move focus only after explicit user input.

- coordinator-health.ts reports generic coordination and owner availability.
  Book diagnostics are copied only from the declared active owner's API; absent
  diagnostics stay unavailable. It does not reimplement Book/Workflow validation.
- types.ts contains private schema 7 coordinator preferences only. Loading never
  imports another plugin's data, writes defaults or transfers timestamp provenance.

Provisioning remains user-driven. A missing community plugin opens Obsidian's
own install page, while an installed and disabled community or core plugin can
be enabled only by its explicit dashboard button. The coordinator never installs,
disables, or configures a companion. An explicit export may merge watched
community-plugin IDs and exact expected values into Community Install Manager's
profile files, but it never applies them to live plugins. Custom watches use a
fixed set of safe comparisons (`equals`, `exists`, `non-empty`, and `one-of`)
and never run user-supplied code.
