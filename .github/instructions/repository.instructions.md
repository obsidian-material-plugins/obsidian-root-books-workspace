---
name: Repository boundaries
description: Human/agent documentation, source, privacy, and release boundaries
applyTo: "**"
---

# Repository boundaries

- Quartz Workspace Sync is an Obsidian community plugin. Source lives in `src/`.
- Keep the published manifest ID `root-books-workspace`; the repository and
  package name are `obsidian-root-books-workspace`, while the display name is
  Quartz Workspace Sync.
- A local checkout may be named `obsidian-quartz-workspace-sync`; do not turn
  a local directory rename into a package/manifest/public-repository migration.
- Treat the Community Directory repository location as release-critical. Before
  renaming or transferring the GitHub repository, obtain confirmation that a
  Directory administrator will update the entry's repository mapping. GitHub
  redirects are insufficient because automated reviews may request nested API
  resources without following them. After an approved move, verify the
  dashboard repository link and run a branch preview before releasing.
- Keep `src/main.ts` limited to lifecycle and orchestration.
- Keep human documentation in `README.md` and `CHANGELOG.md`. Agent-only
  material belongs in `AGENTS.md` or `.github/`.
- Use npm and keep `package-lock.json` reproducible.
- Do not commit `main.js`; attach `main.js`, `manifest.json`, and `styles.css`
  to releases.
- Operate locally and offline by default. Never add telemetry, remote code, or
  dependency installation. The approved Quartz link may read only the explicitly
  selected project's YAML configuration, lockfile, and relevant plugin manifests.
  Check vault identity and real paths, bound file sizes, and keep the chosen path
  in machine-local app storage. Parent suggestions check existence only. Never
  execute configuration or write to the external project.
- Never install, disable, or configure companion plugins. The coordinator may enable an
  installed watched plugin only after the user clicks that target's explicit
  Enable action. Missing community plugins may open Obsidian's own install page.
- Preserve unrelated vault frontmatter and note bodies. All migrations must be
  idempotent.
- Inspect status, diff, ignored files, secrets, author identity, branch, and
  remote before every commit and push.
- Current configuration is current-only: no old record/profile probing, settings
  transfer or fallback domain engine. Private preferences use schema 7; unknown
  versions fail visibly. Preserve unrelated authored files and published history.
- Use the canonical thesis template vault for local plugin development and
  direct build installation only. Treat the thesis fork as the release
  consumer: update Quartz Workspace Sync there only through Obsidian's official
  Community plugins update action. Never copy local development artifacts into
  the fork when validating a release.
