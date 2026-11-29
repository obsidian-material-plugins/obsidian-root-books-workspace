---
name: Product architecture
description: Supported integrations and first-version feature boundary
applyTo: "{src,tests}/**,manifest.json,package.json,styles.css"
---

# Product architecture

Quartz Workspace Sync coordinates four independently installed plugins:

- Folder Notes (`folder-notes`)
- Custom File Explorer Sorting (`custom-sort`)
- Front Matter Title (`obsidian-front-matter-title-plugin`)
- Frontmatter Date Manager (`frontmatter-date-manager`)

Read-only audit adapters must be isolated by target kind and ID,
feature-detected, and visually separate in settings. Community plugins,
Obsidian core plugins, and Obsidian app preferences are distinct watch target
kinds. The dashboard is the sole target-management surface and shows those
kinds as Community plugins, Core plugins, and Options. Core availability uses
the host's actual registry when present. A fallback core lookup must not override
absence from that registry or grant an Enable action. Revalidate the registry at
the explicit click.
Core Enable uses the registered entry's enable(true) and verifies actual state;
do not assume the community manager's methods exist on the core manager. The
native Core plugins page ID is plugins. Use it for disabled/missing cores and
enabled cores without a registered plugin settings tab, preserving return context.
Target and setting descriptions are optional portable data. The editor only accepts detected
stored setting keys and derives navigation labels instead of exposing either
as free text. An existing unavailable saved key may remain unchanged; new keys
must be detected again at Save. Typed expectations preserve null, false, zero
and empty values; one-of alternatives and Advanced JSON use the same validation.
Direct shortcuts follow Obsidian's separate Settings-window
document, may inspect and click non-setting tab controls or a target's nested
Manage dialog until the intended row is rendered, and, for Options, use an
explicit first-party settings page. Explicit navigation adds a temporary
top-left return slip that restores the originating dashboard row and disappears
as soon as the user leaves or closes Settings. Locate and highlight the final
native row after page navigation/autofocus settles. Cancel pending navigation
and focus when its destination is left or closed; scheme and installed-theme
controls are distinct even when a stored key is named theme. Missing community-plugin links
open Obsidian's own install page and provide the same return slip. Installed,
disabled targets are orange and may be enabled only through an explicit user
action. Built-in
checks live in the bundled `default-watch-profile.json`;
vault-specific additions and overrides belong in
`<vault-config>/obsidian-to-quartz-watch-profile.json`. Supported comparisons are fixed,
data-only operations and must never execute user-supplied code. The coordinator may
read and import Community Install Manager's profiles and may explicitly export
community-plugin IDs and exact expected values to those profile files. It must
not install, disable, or write live settings for companion plugins, and it must
never enable one automatically.

`WatchProfileController` is the sole profile writer. Current schema 3 is strict:
invalid, duplicate or unknown fields and unsafe paths fail visibly. Review captures
exact bounded source bytes, directions, destinations and merged/skipped counts.
Serialize writes and recheck each file before its write. Roll back only exact
owned results, retaining recovery if concurrent or ambiguous data prevents it.
Stop/reset persists bounded exact before/after bytes in the current recovery file;
restore across reload only while the live profile still matches its recorded result.
Add cannot replace an existing watch. Stop watching changes neither installation
nor enablement nor live preferences. Close/unload rejects new operations and drains
started work. File success followed by a reload error is reported as saved with a
warning, not as a retryable failed write. No profile or recovery file is created on
load. Explicit opt-in startup export uses the same guarded controller.

The ordinary compatible-plugin browse route offers its Quartz connection
screen, including for saved links. Direct property ordering must open without
requiring a Quartz connection. Return slips restore the catalog directly at
the same expanded card, filters, scroll, and provider action. Keep Discover and
Property order separate, filters visibly labeled, one body scroll area, and
footer actions reachable. Details holds paths, evidence, and provider actions.
Fallback owner shortcuts restore their initiating settings action. Hide each
shortcut when the current catalog has reviewed Directory evidence for the same
Obsidian plugin ID. Keep fallback metadata separate from public review and
installation evidence.
Parent suggestions check existence only. Read config, lock, and
relevant manifests only after explicit connection, or a previously saved link.
Validate the real content directory against the vault and require confirmation
when the build uses a custom location. Keep the link in local app storage, never
plugin data or portable records. Report unknown/disagreement separately from
missing/disabled. The reviewed bundled catalog and validated local cache work
offline. Manual HTTPS refresh reads only the fixed public registry endpoint,
bounds bytes and time, rejects duplicate keys and unsupported contracts,
validates the complete snapshot before replacing the cache, and sends no vault
or link data. Capability-only providers use separate per-note/runtime descriptors
and provider references; show host actions without property-order controls or
implied live API permissions. Applying catalog order must
not insert defaults, even when global completion is opted in.
Managed-property cues are UI-only. Use reviewed descriptors, trusted value
schemas, and the resolved global/local scope; malformed or wrong-scope keys
receive separate feedback. Never group unrelated keys across separated settings.
Use one Material Plugins settings disclosure above native rows, with Quartz
Workspace Sync explicitly identified as presenter. Valid keys have an information
button in the key area; source mode uses one disclosure plus key annotations.
Never use position-dependent dividers or detached repeated-key tags. Details
separate scope/resolution, owner contract and exact reviewed implementations
from live ownership/effective values/watch health. Reuse unchanged owned nodes
across refreshes and preserve focus/open state. The marker does not consume the
property-position preference. Clean up owned nodes/decorations on unload without
document changes; ordering/default tools remain separate.

Book Settings alone owns book appearance/naming/health. Inherited Note Workflow
alone owns creation, inherited templates/date prefixes, automatic established
date-format filename batches, timestamps, initial folder titles, sorting refresh
and its direct unique-note command. QWS offers settings/install navigation and
status; it has no duplicate commands, editors, engines or retained preferences.

The read-only filename resolver uses settings-note-convention/v1 only under the
real Vault.configDir, defaults to index.md when absent, and rejects invalid or
unsupported current records. Old root records and old watch-profile names are
inert. Only Book edits/renames settings notes. QWS property writes participate in
the independent settings-note transaction gate and re-read on epoch changes.

Validate exact optional API v1 claims and status without calling incompatible
methods/getters. Serialize competing claims, drain replaced instances, keep
explicit provider selection and instance-specific releases. Missing/disabled/
incompatible/conflict states never activate a substitute. Preserve a rejected
shutdown fence for ambiguous ownership; successful QWS unload leaves confirmed
companions standalone. No catalog listing or registration order grants writes.
Any unconfirmed suspension retains its exact instance and previous owners as
contenders, including failed startup, incompatible blockers and nonselection.
A conflict flag alone cannot fence replacement adoption. Clear that claim only
after confirmed suspension through the existing selection/release/absence path.
Serialized owner operations recheck active status immediately before their callback.

The property organizer moves complete source slices for supported top-level
keys after a compatible Properties-panel edit loses focus. Position/order actions
never insert defaults, including with automatic completion enabled. Enabling
automatic completion saves the preference without a bulk fill. Explicit insertion
requires a separate review of missing approved defaults in the global note.
The organizer never rewrites a YAML value to reorder it. Optional automatic
completion is off by default and applies only to its documented edit scope;
local notes remain sparse. Malformed or
duplicate-key YAML is skipped with a notice.

It does not own book-aware routing, managed groups, grids, pop-outs, pseudo-tab
dragging, focused Explorer trees, Article Navigator, `.obsidianignore`, bulk
frontmatter deletion, config-note move resolution, Canvas/Base templates, a
second sorting engine, or the retired `book-tabs:` settings mapping.

Watch notifications use a three-second read-only audit interval. The baseline
is updated even while notifications are disabled, and a notice is emitted only
for a newly missing, newly disabled, or newly mismatched issue key. Recovery
removes that key so a later recurrence can notify again.
Read failures are unavailable, separate from missing/disabled/mismatch. Preserve
per-target/rule DOM and focus during polling; rebuild only for profile structure
changes. Keep editor drafts independent from audit refreshes and track all native
editor/review dialogs through pause/unload.

## Effective settings and owner diagnostics

Show actual named owners and useful settings/install recovery. Domain controls
never appear, including stale indexed callbacks. Aggregate Book diagnosis only
through declared bookHealth: 1 on the active owner; unavailable stays unavailable.
Keep validated metadata, monitored coverage, runtime state and catalog evidence
separate. No transfer of private preferences or provenance is supported.

# Native settings ownership refresh

Native Settings indexes all native subpage definitions before companions may
adopt their services. Include custom-rendered actions such as recovery in the
indexed names/descriptions; rendered button text is not automatically indexed. Refresh metadata after adoption/release/selection or polling,
without rebuilding focused forms. Use update() only for structural changes.
Never call update() from a render callback to repair ownership. Native task
commands use the rendered page navigation; return slips restore that page and
originating action after the native transition. Profile replacement/unload rejects
older audit receipts. Catalog consumers retain one validated session snapshot
even after cache failure, with separate refresh and publication freshness.

Bundle packaging embeds THIRD_PARTY_NOTICES.md in main.js. When bundled runtime
dependencies change, review esbuild's input graph and refresh the corresponding
copyright/license texts; installed copies must retain them without extra assets.
