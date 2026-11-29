---
name: Verification
description: Required automated and manual checks
applyTo: "{src,tests,scripts}/**,package.json,manifest.json,styles.css"
---

# Verification

Runtime fixtures use Node's module hooks; development requires Node 22.15 or
newer. Verify no record/default creation on load, invalid current records pause property
tools while watches continue, and shared transaction epochs refresh readers.
Verify QWS never creates/renames notes, writes timestamps or starts a domain engine. Fixture snapshots
and the reviewed catalog must stay synchronized with the contracts repository;
tests themselves must work without that sibling checkout.

For discovery, verify the connection screen on normal browse openings, direct
property ordering without a Quartz connection, saved-link
refresh, disconnect, skip, custom-vault confirmation, config/lock/files mismatch,
oversized/invalid YAML, and external directory-link rejection. Use the real
Settings window for install/settings return, search focus, filters, keyboard
order controls, and copyable Quartz guidance. Browsing must not write notes;
catalog Apply must not complete missing defaults. Never install a provider as a
side effect of testing its information page.
Check a late Community-window focus change before restoring discovery, including
the originating Settings window, expanded details, filter values, scroll, and
provider-action focus. Verify sticky tabs and footer actions at increased zoom.
For manual catalog refresh, verify no startup request, bounded transfers and
deadline, invalid/duplicate-key JSON, stale revisions, unsupported contracts,
cache/storage failures, and preserving the last validated snapshot. Keep
runtime validator snapshots aligned with canonical schemas and fixtures.
For managed-property cues, verify visible/source modes, top/bottom placement,
multiple leaves/windows, empty/invalid/wrong-scope/separated keys, live edits,
theme changes, and unloading. Check Markdown bytes stay unchanged and that a
recognition never includes unrelated Properties rows. Verify the QWS byline is
visible while details are closed, key buttons open/focus the correct entry, and
refreshes preserve open state/focus. Recheck after catalog refresh.

Before pushing a source change, run:

```text
npm ci
npm run format
npm run typecheck
npm run lint
npm test
npm run build
git diff --check
```

Manually test the dashboard with all companions present, each companion
missing, a disabled companion, recommended settings drifting, and the core
Unique Note Creator enabled. Confirm versions and all current/expected values
render correctly; disabled targets are orange and enable only after their
button is clicked; missing community targets open the correct
`obsidian://show-plugin?id=...` page; exposed setting shortcuts open, traverse internal tabs or
nested Manage dialogs when required, scroll to, and highlight the intended row.
Confirm the temporary return slip restores the originating dashboard row after
settings and install-page jumps and is removed after leaving or closing
Settings. Confirm actual provider/capability state without inferring domain
ownership from a watched plugin or catalog entry.
Confirm community, core-plugin, and Obsidian-preference watches support add,
edit, remove, equals, exists, non-empty, and one-of, accept only detected stored
settings, derive navigation labels without raw key/name fields, and survive
reload through the vault override file. Confirm startup and live drift
notifications respect their toggle, do not repeat unchanged issues, and notify
again after a repaired setting drifts a second time. Confirm Community Install
Manager import and merge-safe export preserve unrelated list and settings
entries and export only exact values. Confirm the audit and health panels never
change plugin enablement without an explicit Enable click and never change live
settings. Test Folder Notes detection, filename-source context, plugin
disable/re-enable, explicit companion navigation and read-only Book health.
Domain creation/renaming/appearance tests belong to the independent owners;
QWS must not start a substitute engine when an owner is unavailable. Verify
that an unconfirmed failed startup blocks replacements and unrelated absence
cannot clear its exact instance. Exercise actual serialized owner callbacks:
conflict, suspension and stale instances refuse them; explicit selection or
confirmed release permits only the selected active instance.
Verify startup presentation before interaction, cleanup and rejection of unsupported
current profiles in the disposable vault.

For profile changes, verify review/Cancel is read-only; strict duplicate-key and
oversized input rejection; typed falsy/null/empty values and invalid retained
drafts; detected-key revalidation; Add refusing replacement; stale profile and
per-destination guards; partial write rollback without overwriting concurrent data;
and closed/queued/draining operation boundaries. Verify Stop/reset recovery survives
controller reload and restores only its exact recorded result. Report saved files
with a reload warning rather than encouraging another commit. Check expanded rules,
focus and current values across polling in the real Monitoring page. Tests must
never correct live helper preferences merely to make an expectation pass.
