# Expired dust retention experiment

The experiment compares the published recreation lifecycle (A) with retaining expired GPU dust systems for reactivation (B). Both modes use a single scratch production build of source `fe09420e9136a12a352a80ace2a99fae4e8ead58` (runtime 0.15.0) plus [the reproducible patch](expired-dust-reuse.patch). The patch's SHA-256 is `b29b849bf990e77ee1fe839e069fd952758b92dc99ab7fcbd065be5a4718800f`.

The invocation sequence was [A1](a1-recreate.json), [B1](b1-retain.json), [B2](b2-retain.json), [A2](a2-recreate.json), [B3](b3-retain.json), [A3](a3-recreate.json), [A4](a4-recreate.json), [B4](b4-retain.json). Every invocation contains one 300-body and one 1,000-body representative workload at merged 16³. All sixteen runs preserved exact workload identity, removal counts, body peaks and renderer configuration. See the [experiment results and decision](../../performance-prototype.md#expired-dust-retention-ab-experiment-vs-012).

To reproduce from the repository root, create a scratch checkout and isolate the service from the main development project. The Docker Compose override removes host port bindings. No host dependency installation is needed.

```sh
evidence_dir="$PWD/docs/performance-results/2026-12-19-expired-dust-ab"
experiment_dir=$(mktemp -d)
git archive fe09420e9136a12a352a80ace2a99fae4e8ead58 |
  tar -x -C "$experiment_dir"
patch -d "$experiment_dir" -p1 < "$evidence_dir/expired-dust-reuse.patch"
cp "$evidence_dir/compose.ab.yaml" "$experiment_dir/compose.ab.yaml"
cd "$experiment_dir"
mkdir output

docker compose -p voxel-strike-dust-ab -f compose.yaml -f compose.ab.yaml \
  --profile production --profile test build production e2e
docker compose -p voxel-strike-dust-ab -f compose.yaml -f compose.ab.yaml \
  --profile production up --wait production

for run in a1-recreate b1-retain b2-retain a2-recreate b3-retain a3-recreate a4-recreate b4-retain; do
  mode=${run#*-}
  docker compose -p voxel-strike-dust-ab -f compose.yaml -f compose.ab.yaml \
    --profile test run --rm -v "$PWD/output:/output" e2e \
    node scripts/profile-browser.mjs --profile representative --bodies 300,1000 \
    --chunks 16 --colliders merged --repetitions 1 --dust-reuse "$mode" \
    --output "/output/$run.json" || break
done

docker compose -p voxel-strike-dust-ab -f compose.yaml -f compose.ab.yaml \
  --profile production down
```

Later-stage dust setup timings reflect the opportunity to reuse expired systems. The measurement includes synchronous emit/start work, and frame p95 captures scheduling under the container software renderer. GPU allocation bytes and visual equivalence require additional hardware testing. The production implementation continues to dispose expired particle systems.
