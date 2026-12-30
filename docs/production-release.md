# Production container and static release

## Local production smoke test

The production service is opt-in. It shares no development dependency volumes, has a read-only root filesystem, and joins an internal Compose network for browser tests and a separate bridge for its published port. Its host binding is `127.0.0.1:4173`. Some Docker runtimes suppress published ports when a container has only internal networks. The smoke script checks both container-side assets and the host HTTP endpoint using the existing `curl` command.

```sh
docker compose --profile production up --build --wait production
sh scripts/smoke-production.sh
docker compose run --build --rm -e VOXEL_STRIKE_TEST_URL=http://production:8080 e2e pnpm exec playwright test
```

The server provides four entry points for sorties, training, benchmarks and model inspection.

- `http://localhost:4173/`
- `http://localhost:4173/flight.html`
- `http://localhost:4173/benchmark.html`
- `http://localhost:4173/models.html`

The production browser suite verifies Havok initializes and the game operates under the CSP, including the ordinary sortie, training and benchmark entry points. The browser data for port 4173 is separate from the development origin on port 5173. Export and import a replay to move it.

Stop only this service when finished:

```sh
docker compose --profile production stop production
```

## Reproducible static archive

After versions, changelog, tag name and the full release checks agree, create the annotated local tag. The release script exports the exact tag commit using Git's archive format as the Docker build context. Working-tree changes and untracked files cannot enter the artifact. The pinned packaging stage verifies all workspace versions and the changelog, and archive metadata uses a fixed epoch and embeds the commit SHA. Use the actual release version in the command.

```sh
sh scripts/build-static-release.sh v0.8.0 artifacts
```

This produces two files.

- `artifacts/voxel-strike-0.8.0-static.tar.gz`
- `artifacts/voxel-strike-0.8.0-static.tar.gz.sha256`

The archive contains one `voxel-strike-0.8.0/` root with `dist/`, the first-party `LICENSE`, runtime notices, README, changelog, server configuration, a pinned standalone Compose service, `RELEASE.json` identifying the tag and commit, and `RUN.md`. The static server serves `/LICENSE` from `dist/LICENSE`. The packaging stage rejects missing or mismatched first-party license files, missing entry pages, symbolic links, unpinned server images, version drift, invalid revisions and invalid epochs. From the extracted directory, `docker compose up --wait` launches the prebuilt game on localhost without a development toolchain.

For archives through v0.16.0, Docker runtimes that suppress internal-network port publishing can use the [local Compose override](troubleshooting.md#run-a-published-static-release) in the extracted directory. The downloaded archive and checksum remain immutable.

Verify the archive in the pinned tooling image.

```sh
docker run --rm \
  -v "$PWD/artifacts:/artifacts:ro" \
  node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 \
  sh -ec 'cd /artifacts && sha256sum -c voxel-strike-0.8.0-static.tar.gz.sha256 && tar -tzf voxel-strike-0.8.0-static.tar.gz'
```

Build an independent second artifact from the exact annotated tag on a separate BuildKit builder. A shared builder can reuse an in-progress build step across concurrent invocations, including a build with `--no-cache`. Create a temporary builder for the repeat build and compare the archive and checksum before publication.

```sh
(
  set -eu
  repro_builder=$(docker buildx create --driver docker-container)
  trap 'docker buildx rm "$repro_builder"' EXIT
  BUILDX_BUILDER="$repro_builder" VOXEL_STRIKE_RELEASE_NO_CACHE=1 \
    sh scripts/build-static-release.sh v0.8.0 artifacts/repeat
) && docker run --rm \
  -v "$PWD/artifacts:/artifacts:ro" \
  node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 \
  sh -ec 'cd /artifacts && cmp voxel-strike-0.8.0-static.tar.gz repeat/voxel-strike-0.8.0-static.tar.gz && cmp voxel-strike-0.8.0-static.tar.gz.sha256 repeat/voxel-strike-0.8.0-static.tar.gz.sha256'
```

## GitHub release attachment

Create the annotated tag and GitHub Release only after the repository's normal release checks pass. Attach both exact files without `--clobber`. Published version assets are immutable.

```sh
gh release upload v0.8.0 \
  artifacts/voxel-strike-0.8.0-static.tar.gz \
  artifacts/voxel-strike-0.8.0-static.tar.gz.sha256
gh release view v0.8.0 --json tagName,isDraft,isPrerelease,assets
```

The Quality workflow starts the same checked production image, verifies its response headers and executes the critical browser scenarios against it. Release publication attaches the verified archive and checksum to the exact annotated tag. Static hosting requires an origin root with the current absolute asset paths.
