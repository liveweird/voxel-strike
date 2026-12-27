# Voxel Strike repository instructions

Follow the current [development plan](tasks/plan.md) and [milestone checklist](tasks/todo.md). The initial browser prototype is a performance experiment. Record measured results before treating stack choices as final.

## Container workflow

- Use Docker Compose for dependency installation, package management, development, tests, type checking and builds. Run commands from the repository root.
- Use `docker compose run --rm game pnpm check` for the combined checks.
- After a generator or rules version bump, review references to the outgoing versions and run `docker compose run --rm game pnpm test:sortie-versions` before the combined checks. Follow the [version bump preflight](docs/quality.md#sortie-version-bump-preflight).
- Use the existing desktop browser for real-GPU testing at `http://localhost:5173`.
- Ask the user before installing tools or dependencies on the host. Keep dependencies in project-specific container volumes, and commit the lockfile when dependencies change.

## Engineering conventions

- Use strict TypeScript and explicit contracts at module boundaries. Keep engine-specific presentation and physics adapters separate from voxel state and game rules.
- Keep voxel data authoritative. Derive meshes and collision shapes from it. Batch edits and verify geometry and collision after destruction.
- Prefer focused tests for meaningful behavior and edge cases. Keep performance scene inputs reproducible, and record the hardware, renderer and measured workload.
- Preserve existing user changes and other contributors' work. Update documentation and checklist acceptance evidence alongside behavioral changes. Follow the parent development and review workflow for delegation and independent reviews.

## Task execution

- Give each agent a bounded brief with relevant paths, ownership, constraints and acceptance checks. Use a fresh context when the brief and repository provide enough context. Keep independent review for substantive changes.
- Scope repository reads to the relevant files and excerpts. Save verbose test and build output to a local log and surface the result, failure details and totals.
- Where usage counters are available, record cached and uncached input tokens, output tokens, elapsed time and validated review findings for comparable increments. Keep local telemetry under `artifacts/`.

## Backlog, commits and releases

- Maintain [BACKLOG.md](BACKLOG.md) for parked work, with stable IDs, status, context and revisit conditions. Update it when deferring a decision or feature. Track the current implementation work in [tasks/todo.md](tasks/todo.md).
- Maintain [CHANGELOG.md](CHANGELOG.md). Add user-facing changes under `Unreleased` in the same increment that changes behavior. Curate entries by impact when cutting a release.
- Work in small, cohesive increments. Run the relevant container checks, review the staged diff and commit each verified increment using descriptive conventional commit messages (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`). Keep the default branch runnable; use short-lived branches when parallel or risky work warrants them.
- Release frequently at useful, verified checkpoints. Use Semantic Versioning. During `0.x` development, use minor increments for new functionality and patch increments for compatible fixes; document breaking changes explicitly. Reserve `1.0.0` for the first stable release.
- Synchronize the root and workspace package versions with the changelog release heading. Run `docker compose run --rm game pnpm release:check vX.Y.Z` and the full project checks, commit the release changes, create an annotated `vX.Y.Z` tag, and push the verified commit and tag to GitHub. Create the corresponding GitHub Release from that tag with curated release notes. Keep technical previews as GitHub prereleases.
- For static preview and playable releases, build the versioned `static-artifact` target from the verified release commit. Use a separate BuildKit builder for the reproducibility build, verify the checksum and standalone Compose runner, and attach the archive and checksum to that GitHub Release. Follow [production packaging](docs/production-release.md).
- Verify the remote tag and GitHub Release after publishing. Treat published version tags as immutable; correct a release with a subsequent version. Keep generated caches, dependency directories, credentials and local build artifacts out of Git.
