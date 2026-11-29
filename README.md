# Quartz Workspace Sync

Quartz Workspace Sync monitors configured plugin and app watches, discovers
compatible plugins and organizes Material Plugins settings in Markdown notes.
Each plugin remains independently useful.

Book Settings owns book appearance, settings-note filenames and book health.
Inherited Note Workflow owns note creation, templates, date prefixes, automatic
date-format filename changes and the unique-note command. QWS shows their actual
owner status and opens the correct settings or install page. Missing, disabled,
incompatible or conflicting owners do not activate a QWS substitute.

The optional API v1 validates capabilities and service bundles, suspends/drains
replaced owners and retains a shutdown fence for pending writes. A coordinator
unload leaves confirmed active companions running independently. Discovery
listings do not grant live ownership or permission to write private settings.

This development build uses private settings schema 7 and the current neutral
filename record. It does not import previous plugin preferences or convert old
configuration files. Published install identities remain unchanged.

## What it coordinates

The native settings home opens separate **Monitoring**, **Material Plugins
settings**, **Feature owners**, and **Vault and runtime health** pages. Monitoring
shows only the configured target/rule counts, last successful check and any latest
check or profile error. This coverage does not imply that every installed plugin
or feature is watched. Ownership updates refresh status without rebuilding drafts.

The command palette also offers **Open monitoring**, **Arrange shared properties**
and **Browse compatible plugins**. Ordering opens directly without a Quartz link.
Profile import/export/reset and optional startup export are under Monitoring →
Watch profile tools. Native Settings search still indexes the subpage controls.

Quartz Workspace Sync works with four independently installed community
plugins. Its settings dashboard audits each one separately and shows its
installed version, enabled state, every watched setting, and the current and
expected value. Green cards are ready, orange cards are installed but disabled,
and red cards need attention. An orange card can enable its plugin after an
explicit click. A missing community plugin offers its Obsidian install page
through an `obsidian://show-plugin` link. Community plugins,
core plugins, and Obsidian options have separate dashboard sections, and each
colored target card owns Edit watch rules and Stop watching. Each setting exposed in a
settings screen is chosen from the target's detected stored values; users do
not type internal keys or visible row names. Its shortcut opens Obsidian's
separate Settings window, checks the live rendered row names, clicks through a
plugin's own settings tabs or nested Manage screen when required, and then
scrolls to, focuses, and highlights the matching row. A temporary return slip
goes back to the same dashboard item and disappears when Settings is closed or
another settings page is chosen. The coordinator falls back to a settings search when
a setting is not represented in the current target UI. The same return slip is
available after opening a missing plugin's install page. The coordinator never installs,
disables, or configures another plugin for you, and never enables one without
that explicit dashboard action.

- **Folder Notes** owns folder-note creation and naming.
- **Custom File Explorer Sorting** owns File Explorer ordering.
- **Front Matter Title** displays folder-note titles without injecting aliases.
- **Frontmatter Date Manager** owns `created` and `updated` timestamps.

Use Inherited Note Workflow for its unique-note command and ribbon action.

The thesis template uses Community Install Manager to install registry plugins
and merge a curated selection of companion settings. Other vaults can use the
same approach or configure the four companions manually.

The coordinator can show one startup summary when a watched target is missing,
disabled, or misconfigured. It then checks the watched state every three
seconds and notifies only when a new problem appears; a repaired setting can
trigger another notification if it drifts again. Notifications can be turned
off independently of the dashboard.

## Watch profile

The four workflow companions come from the repository's
`default-watch-profile.json`. Every target and setting may explain why it is
watched; the bundled companions include those explanations. The dashboard is
also where targets are added, edited, and removed. The first change creates the vault-specific override
`.obsidian/obsidian-to-quartz-watch-profile.json`, which can be tracked in Git and is
not replaced by plugin updates. **Restore bundled defaults** removes the
override and uses the default profile shipped with the currently installed
coordinator version. Stop watching and reset first review their exact scope and
keep the previous profile in `.obsidian/obsidian-to-quartz-watch-recovery.json`.
**Review recovery** survives a plugin reload and restores those exact previous
bytes only while the current profile still matches that action's result. It
never overwrites later profile edits. The next stop/reset replaces the last
recovery copy; ordinary editing can make an older recovery stale.

Watch editing offers text, finite-number and boolean controls, typed accepted
values for One of, and Advanced JSON for complex values. It shows current values,
keeps invalid drafts inline, and has a stable Cancel/Save footer. New paths must
be detected from the selected target. Existing unavailable saved rules may be
retained; Add never replaces an already watched target. No enabled-state switch
or expected-value control changes a live preference.

Import, export and reset have separate reviews naming direction, destinations,
counts and skipped non-exact rules. Files are checked again before writing.
Multi-file exports roll back only their own exact bytes after failure and report
unconfirmed recovery rather than overwriting concurrent edits. Invalid, duplicate-
key or oversized profile data fails visibly. Unknown current fields and invalid
rules are rejected instead of silently being dropped. Monitoring refreshes value
and availability text without replacing expanded rule rows or focused actions;
an unreadable target is shown as unavailable, separately from missing or disabled.

The settings screen keeps community plugins, core plugins, and Obsidian Options
separate. Options can target General, Appearance, Interface, Editor, Files and
links, Hotkeys, or Keychain while reading only safe stored values detected in
`app.json`, `appearance.json`, `hotkeys.json`, and `types.json`; the coordinator never
reads Keychain secrets. Checks can
require an exact value, any value, a non-empty value, or one of a JSON list of
accepted values. Core plugins expose their settings through their live options
or their vault configuration file; a core plugin that exposes neither can still
be watched for enablement.

Custom File Explorer Sorting stores its active state under the internal key
`suspended`. Therefore `false` means the sorting runtime is active. The coordinator
renders this positively as **Active** and does not pretend it is a toggle in the
plugin's settings screen; the state is controlled by Custom Sort's ribbon icon
and commands.

The coordinator can import Community Install Manager's plugin list and selected settings
into its watch profile. It can also merge watched community-plugin IDs into
`community-plugins-list.json` and exact expected values into
`community-plugins-settings.json`, either with a button or through an opt-in
startup export. Existing unrelated entries and version pins are preserved.
Existence, non-empty, and one-of checks are intentionally skipped because they
do not identify one value for Community Install Manager to apply. The coordinator still
does not install, disable, or write live plugin settings. Enabling is limited to
the explicit action on an installed, disabled target.

The dashboard separates configured watch results from runtime feature owners.
Book health comes only from an active owner's declared read-only diagnostic API;
missing support is reported as unavailable.

## Settings-note locations

Book Settings edits global/local filenames through its own Preview and Apply
transaction. QWS reads only plugin-settings.json under the actual vault
configuration directory. Missing records use index.md; invalid current records
pause dependent property tools while monitoring stays available. Old root
records are inert and are never probed, synchronized or removed.

## Material Plugins settings

The property section lists portable keys and their owners, including the
Exerciser preview limit and the Custom File Explorer Sorting syntax used by
the Quartz adapter. Choose whether these keys appear at the top or bottom of a
settings note and arrange their order with the arrow controls. After an actual
edit to a recognized property, leaving Properties lets the coordinator move
whole YAML blocks in that note. This preserves multiline values such as
`sorting-spec: |`, comments, quoting, unrelated properties, and line endings.
Changing position or applying a manual order also updates existing settings
notes immediately.
These position/order actions never add values, including when automatic
completion is enabled. Malformed, duplicate-key or alias-sensitive frontmatter
stays unchanged; partial results name the notes that could not be arranged.

**Review and add defaults** reads the actual global note, lists only missing
approved properties and their proposed values, and requires an explicit Add
action. Changed source, locations or approved defaults require a new review.
Authored empty/null values remain authored; local notes stay sparse. Reviewing
or cancelling writes nothing. Missing notes are never created implicitly.

**Automatically complete global defaults** is separately off by default. Turning
it on only saves that preference. After a later edit to a recognized property in
the global note, leaving Properties can add missing approved defaults. Simply
moving focus does nothing. Ordering cancels queued completion so its effect stays
order-only. Markdown exercise source under `assets/exercises/` is excluded from
these property writes and cues, even when a project file is named `index.md`.

**Arrange shared properties** opens ordering without a Quartz connection.
**Browse compatible plugins** opens a Quartz connection screen first, then a
searchable offline catalog covering reviewed Exerciser previews and Custom Sort.
**Discover** shows compact capability cards with labeled Search, Host, and Show
filters. **Details** reveals providers, installation actions, and reviewed evidence.
Obsidian actions open its own installation or settings screen with a return
control; enabling an installed disabled provider requires an explicit click.
Quartz installation steps are copyable guidance that you run yourself.
**Property order** keeps joined arrow buttons beside each key, supports keyboard
use, and disables movement at each endpoint. **Apply order** moves existing blocks
without inserting missing defaults. Closing or cancelling discards the draft.
Both views use one scroll area and keep their footer actions reachable.

Quartz status is optional. The first screen may suggest `quartz.config.yaml` in
the vault's parent by checking only its existence. **Read installation status**
explicitly permits read-only access to that project's
configuration, lockfile, and relevant installed plugin manifests. The reader
checks that its content directory resolves to this vault, reports conflicting
evidence, and never executes configuration or changes the project. A custom
content location requires your confirmation. Chosen paths are kept only in
local app storage, outside syncable vault files. A saved link is checked again
when discovery opens; **Continue to plugins** accepts the saved summary and
**Project details** reveals its path. **Disconnect** forgets it. **Use Obsidian
only** keeps Obsidian-only discovery available. Unsupported or inaccessible
projects show unknown status.

Opening settings or discovery makes no network request. Manual online catalog
refresh downloads only the public reviewed registry from GitHub, with no vault
data or project paths. The entire response must pass the bundled contract,
ownership, provider, URL, revision, and 256 KiB size checks before use. Validated
data is saved in local app storage for offline use. Failed refreshes keep the
last validated catalog, or the bundled snapshot when no valid cache exists.
New contract versions require an updated coordinator; remote data cannot add
schemas or executable behavior.
Reviewed per-note and runtime features may also appear without settings keys.
Their cards offer provider actions but do not participate in property ordering
or add defaults. A runtime listing does not confirm a live API connection.

Recognized settings notes have one **Material Plugins settings** disclosure above
the property rows, with **Shown by Quartz Workspace Sync** identifying the
presenter. A small information button beside each valid setting key opens its
description, declared scope, resolution rule and owner contract. Reviewed
implementations appear only where the catalog has matching evidence; they do
not imply an active provider or a monitoring result. Invalid values and
wrong-scope properties appear separately under **Check these properties**.

The same rule applies with properties at the top, bottom or separated by other
keys. Labels do not reorder properties or change their values. Source mode uses
one disclosure and dotted key annotations; no label is written into Markdown.
The bundled registry includes the global Exerciser preview limit and the string
shape of `sorting-spec`. Custom Sort itself validates the sorting grammar.

## Installation

The published Community plugins entry keeps the `root-books-workspace` ID, so
existing installations can update normally. The GitHub repository remains
`obsidian-root-books-workspace`. After its release, install or update the plugin
through Obsidian's Community plugins screen. Manual installations
need the three standard release assets:
`main.js`, `manifest.json`, and `styles.css`. The default watch profile is
compiled into `main.js`.

```text
.obsidian/plugins/root-books-workspace/
```

Enable the plugin, review the coordinator dashboard, and install or configure
anything that needs attention through Obsidian or a plugin manager of your
choice.

The canonical thesis template vault is the local-development host. The thesis
fork is a release consumer and is deliberately updated only through Obsidian's
official Community plugins update action; local builds are never copied into
that fork.

## Portable contracts

This build declares settings-note-convention/v1 for current filename reads,
companion-integration/v1 for optional ownership and filename-write fencing, and
property-descriptor/v1 plus compatible-plugin-registry/v1 for validated metadata.
It does not implement the Book or Workflow domain contracts. Each implementation
and Quartz counterpart releases independently.

## License

[0BSD](LICENSE)

## Settings ownership

Shared values remain in their global/local Markdown notes. The owning plugin
defines scope and semantics. QWS reads supported helper preferences for watches
and navigation; it never corrects another plugin's private settings. Current
watch overrides use only obsidian-to-quartz-watch-profile.json under the vault
configuration directory. Saving/resetting that profile leaves unrelated files
untouched.
