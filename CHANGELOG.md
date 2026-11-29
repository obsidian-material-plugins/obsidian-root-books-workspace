# Changelog

## 0.16.1

- Update the bundled URI parser to fast-uri 3.1.9.
- Hide the Book Settings and Inherited Note Workflow shortcuts when the
  reviewed catalog already contains the same Obsidian plugin. Offline
  shortcuts explain when the current snapshot lacks reviewed evidence.

## 0.16.0

- Find Arrange shared properties, Review and add defaults, and automatic
  completion by searching for their action names in Obsidian Settings.

- Remove excessive blank space in narrow native settings rows by bundling the
  reviewed Material Plugins UI 0.1.1-preview.4 presentation update.

- Keep an unconfirmed provider's ownership claim until its exact instance confirms
  suspension, including failed startup and rejected or nonselected providers.
  A replacement cannot start while shutdown is uncertain.
  Recheck active ownership before running a queued owner operation.

- Restore keyboard focus to the local Book Settings or Inherited Note Workflow
  discovery action after returning from its settings, keeping the search and card open.

- Keep absent core plugins distinct from disabled installed plugins. Do not
  offer or attempt Enable for an unknown core ID when the host registry is available.
  Enable registered core plugins through their own persisted action, and return
  to the originating watch from Core plugins when a separate settings page is unavailable.
  Identify the actual stored settings file when its JSON cannot be read.

- Focus watched settings after native page navigation settles. Keep the Options
  color-scheme shortcut on the scheme control rather than the Themes picker,
  and cancel pending navigation/focus when the user leaves or closes Settings.

- Include watch-profile recovery in native Settings search metadata.

- Replace position-dependent property dividers and detached repeated labels with
  one Material Plugins settings disclosure, explicitly presented by Quartz
  Workspace Sync. Add key information controls and consistent source annotations,
  with scope, contract ownership and reviewed implementations in details.
  Keep authored order, native value width and focused controls intact.

- Keep the bundled Date Manager expectation aligned with exercise-source timestamp
  exclusions, without changing that helper's live preferences.

- Add typed watch expectations and accepted-value lists, Advanced JSON, current
  values, inline validation and a reachable Cancel/Save footer. Guard target
  loading, pending saves, closed editors and concurrent profile edits.
- Review Stop watching, reset, import and export before writing. Keep a persisted,
  exact-source recovery copy for stop/reset, preserve unrelated profile entries
  and pins, and report partial failure without overwriting newer bytes.
- Refresh monitored values and availability in place. Separate unavailable reads
  from missing/disabled/mismatched targets and revalidate explicit Enable.
- Reject malformed, duplicate-key, unknown-field or invalid current profile data
  instead of silently dropping rules; remove the earlier unreviewed write paths.

- Use native task pages for monitoring, property tools, owners and diagnostics;
  add direct monitoring, property-order and discovery commands. Keep all controls
  searchable and refresh ownership metadata without replacing focused forms.
- Show exact configured watch coverage and successful-check freshness separately
  from health; reject late results after profile changes or unload. Return from
  companion settings to the originating task and action.
- Share the validated catalog across reopened consumers even when caching fails,
  and distinguish refresh attempt/success/error from catalog publication date.

- Separate existing-property position/order from default insertion. Add reviewed
  global defaults with exact-source/location/descriptor checks and a separate
  off-by-default preference that affects later actual Properties edits only.
- Keep local notes and exercise project Markdown sparse/unchanged, preserve
  authored YAML slices, report partial arrangements and cancel stale queued work.
- Bundle the pinned Material Plugins UI independently, use explicit association
  cues and support property ordering without a Quartz connection.
- Remove built-in Book/Workflow fallback engines, duplicate unique-note entry points, domain preferences and naming/appearance editors. Link to the actual owner instead.
- Preserve validated single-owner selection and drain/shutdown fences; distinguish missing, disabled, incompatible and conflicting providers. Keep monitoring available independently.
- Use current-only private schema 7 and watch-profile filename; remove obsolete date-format dependencies. Book diagnosis now comes only from the active owner API.

- Read only the current configuration-directory filename record. Keep standalone index defaults, reject invalid current records, and leave old root files untouched. Use only the canonical add-date-to-new-notes key.

- Keep monitored values, exact filename agreement, validated property metadata and owner-supplied diagnostics separate from runtime permissions.
- Protect property writes with the independent settings-note transaction gate while Book Settings owns naming transactions.
- Stop creating filename records and repairing global defaults on load. Keep
  default insertion opt-in and global-only; leave invalid values untouched.
- Add the offline compatible-plugin discovery dialog with a Quartz connection
  screen, reviewed Exerciser cards, installation/settings handoffs and return,
  copyable Quartz guidance, and accessible joined order controls.
- Add optional, explicitly linked Quartz status checks with vault/path validation,
  local-only link storage, and separate config/lock/manifest disagreement states.
  Apply catalog order without inserting defaults.
- Add explicit HTTPS catalog refresh with strict schema, ownership, evidence,
  duplicate-key, revision, and size validation, plus an offline cache. Invalid
  or unavailable downloads preserve the last validated catalog. No vault data
  or local project paths are transmitted.
- Support reviewed per-note and runtime capability cards without dummy
  settings-note keys, property-order controls, or implied runtime permissions.
- Mark validated compatible properties in recognized settings notes through
  native key information controls and source-editor annotations. Keep invalid
  or wrong-scope keys separate; presentation never changes Markdown.

- Redesign discovery with a compact saved Quartz link, labeled filters, provider
  details, and a separate Property order tab. Keep one scroll area, reachable
  footer actions, keyboard focus, and exact return from native plugin settings.

## 0.15.2

- Restore the canonical repository and package name
  `obsidian-root-books-workspace` without changing the published
  `root-books-workspace` manifest ID or Quartz Workspace Sync display name.
- Require Community Directory repository mapping coordination before any future
  GitHub rename or transfer so automated reviews do not depend on redirects.
- Replace `!important` stylesheet overrides with narrowly scoped selectors for
  invalid filename inputs, remove buttons, tabs, and File Explorer folders.

## 0.15.1

- Remove a redundant host name from the directory description so the community
  release review can accept the listing.

## 0.15.0

- Keep the published `root-books-workspace` plugin ID and adopt the display name
  Quartz Workspace Sync while the repository remains `obsidian-to-quartz-workspace`.
  Preserve settings from the short-lived preview install folder and migrate the
  existing watch profile.
- Add independent global/local filename choices, live collision feedback, and
  previewed Obsidian-native note renames under `book-structure/v2`.
- Arrange supported settings-note properties after Properties loses focus;
  optionally fill shipped defaults in the global note only.
- Apply position, order, and global-default changes to existing settings notes
  immediately; remove the stray sorting example from Settings and refresh book
  folder decoration when Obsidian finishes loading frontmatter.
- Recheck the reviewed rename plan before applying, require exact source paths,
  and skip YAML arrangements that would change values or break aliases.
- Preserve manually edited folder-note `title` values instead of restoring the
  folder name on every modification.
- Avoid a duplicate TypeScript check in CI while retaining typechecking for
  standalone builds and the full verification job.
- Write book appearance as a `book-appearance/v2` literal `panel` block while
  continuing to read existing v1 mappings.
- Added a prominent vault-note convention setting that can follow Folder Notes,
  use `index.md`, match the folder name, or use a custom basename, plus a
  separate root workflow-note basename and a Quartz compatibility warning.
- Show installed but disabled watched plugins in orange with an explicit Enable
  action. Missing community plugins now open their Obsidian install page, with
  the same return-to-dashboard control used by settings shortcuts.

## 0.14.0

- Bound Custom Sort refresh retries to three failed command attempts and log the triggering reasons instead of retrying indefinitely.

- Moved the repository and package identity to the
  `obsidian-material-plugins` organization while preserving the published
  `root-books-workspace` Obsidian plugin ID.
- Replaced the monolithic ecosystem version with explicit
  `book-structure/v1` and `book-appearance/v1` contract declarations so the
  Obsidian and Quartz implementations can release independently.

## 0.13.1

- Coordinated the ecosystem release with Custom File Explorer Sorting
  Support's targeted article-navigation popovers. Obsidian to quartz workspace behavior
  and the portable book metadata contract are unchanged.

## 0.13.0

- Coordinated the ecosystem release with Custom File Explorer Sorting
  Support's intentional-backlink preservation, native Quartz previews, and
  Finnish article-navigation labels. Obsidian to quartz workspace behavior and the
  portable book metadata contract are unchanged.

## 0.12.0

- Reorganized the watched-state dashboard into Community plugins, Core
  plugins, and Options, with Add, Edit, and red Remove actions directly on the
  colored status surface instead of duplicated profile cards.
- Added optional target and per-setting explanations, systematic Options-page
  selection, and a detected-setting picker that keeps internal keys and
  rendered-row matching out of the user-facing form.
- Made setting shortcuts follow Obsidian's separate Settings window, prefer an
  exact rendered name, click through a plugin's internal settings tabs and
  nested Manage screens, and provide a temporary return slip back to the same
  dashboard item before falling back to Settings search.
- Audited the four bundled companion settings against their live Obsidian
  screens, corrected the Folder Notes file-type route, and stopped offering
  shortcuts for two Frontmatter Date Manager values that have no visible row.
- Added an in-app browser for Obsidian's bundled Lucide icons and applied each
  book's icon and accent to native tab titles and first-level Explorer folders.
- Moved the four bundled companion checks into a versioned default watch
  profile with a Git-trackable vault override that survives plugin updates.
- Added separate community-plugin, Obsidian core-plugin, and Obsidian preference
  watches, with Edit and Remove actions for every target.
- Added startup and three-second live drift notifications plus direct setting
  shortcuts that open, scroll to, focus, and highlight settings exposed by the
  target UI.
- Added merge-safe Community Install Manager import and export, including an
  opt-in startup export for plugin IDs and exact expected values.
- Presented Custom Sort's internal `suspended: false` runtime state as the
  positive **Active** state and stopped treating it as a settings-page toggle.
- Rejected legacy watch-profile schemas instead of silently migrating them.
- Removed the startup conversion path and persisted migration flag for retired
  `book-tabs`, loose color, and unprefixed icon metadata.

## 0.11.0

- Replaced the terse companion summary with a coordinator dashboard showing
  installation, enablement, version, and every current-versus-expected setting
  value with clear ready and mismatch states.
- Added direct shortcuts to companion settings and the Community plugins page.
- Added a declarative custom watch profile so users can monitor installed
  plugins and selected setting paths without changing Toolkit code.
- Added read-only import of Community Install Manager's selected-settings
  profile.
- Added health reporting for root workflow metadata, first-level book indexes,
  portable appearance metadata, Toolkit runtime services, and the Custom Sort
  refresh command.

## 0.10.0

- Reduced companion integration to a read-only health audit. Obsidian to quartz workspace
  no longer installs or enables plugins, rewrites their settings, disables the
  core Unique Note Creator, or opens a mutating onboarding flow.
- Moved reusable companion provisioning to the thesis template's curated
  Community Install Manager profile while preserving manual configuration for
  other vaults.
- Kept the first-level-book workflow, portable appearance metadata, note/date
  pipeline, folder-title synchronization, selective sorting refreshes, and
  unique-note action unchanged.

## 0.9.3

- Coordinated the ecosystem release with folder-page directory sorting in
  Custom File Explorer Sorting Support. Obsidian to quartz workspace behavior is unchanged.

## 0.9.2

- Renamed the plugin display name to Obsidian to quartz workspace so the replacement
  repository can be submitted independently of the archived community entry
  that still reserves Root Books Workspace.
- Kept the stable `root-books-workspace` plugin ID and installation directory.

## 0.9.1

- Published Root Books Workspace from a fresh repository so Obsidian can bind
  the new `root-books-workspace` plugin ID without conflicting with the
  registered `scope-tabs` ID in the archived Root Books Tabs repository.
- Adopted Obsidian 1.13's declarative, searchable settings API and removed
  manual settings headings.
- Added typed frontmatter boundaries so release scans no longer report unsafe
  assignments or member access.
- Added GitHub build-provenance attestations for release assets and replaced
  the license text with GitHub's recognized 0BSD form.

## 0.9.0

- Replaced the archived Root Books Tabs implementation with Root Books
  Workspace and a new `root-books-workspace` plugin ID.
- Added explicit setup and isolated audits for Folder Notes, Custom File
  Explorer Sorting, Front Matter Title, and Frontmatter Date Manager.
- Added portable `panel.icon` and direct-hex `panel.accent` book metadata,
  appearance editing, passive tab decoration, and a current-book status item.
- Added folder-note title synchronization, inherited note templates and date
  prefixes, filename-derived creation dates, and selective ordering refreshes.
- Added a replacement unique-note command and ribbon action. The core Unique
  Note Creator is disabled only when the user accepts the recommended setup.
- Kept workspace routing, managed groups, grids, pop-outs, focused Explorer
  views, Article Navigator, bulk frontmatter tools, and the legacy sorting and
  `book-tabs` configuration outside this first release.
