import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const script = resolve('scripts/package-static-release.sh');
const testImage = `nginx/example@sha256:${'a'.repeat(64)}`;
const testRevision = 'b'.repeat(40);
const testLicense = 'Project license fixture\n';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'voxel-strike-package-test-'));
  mkdirSync(join(root, 'apps/game/dist/assets'), { recursive: true });
  mkdirSync(join(root, 'config/nginx'), { recursive: true });
  writeFileSync(join(root, 'config/nginx/default.conf'), 'server {}\n');
  writeFileSync(join(root, 'config/nginx/security-headers.conf'), '# headers\n');
  writeFileSync(join(root, 'package.json'), '{"version":"1.2.3"}\n');
  writeFileSync(join(root, 'README.md'), '# Voxel Strike\n');
  writeFileSync(join(root, 'CHANGELOG.md'), '## [1.2.3]\n');
  writeFileSync(join(root, 'LICENSE'), testLicense);
  writeFileSync(join(root, 'apps/game/dist/LICENSE'), testLicense);
  for (const page of ['index.html', 'flight.html', 'benchmark.html', 'models.html']) {
    writeFileSync(join(root, 'apps/game/dist', page), `<!doctype html><title>${page}</title>\n`);
  }
  writeFileSync(join(root, 'apps/game/dist/assets/game-AbCd1234.js'), 'export const game = true;\n');
  writeFileSync(join(root, 'apps/game/dist/assets/HavokPhysics-AbCd1234.wasm'), 'wasm-fixture\n');
  return root;
}

function packageFixture(root, output) {
  mkdirSync(output, { recursive: true });
  execFileSync('sh', [script, 'v1.2.3', output, root], {
    env: {
      ...process.env,
      SOURCE_DATE_EPOCH: '1700000000',
      NGINX_IMAGE: testImage,
      SOURCE_REVISION: testRevision,
    },
    stdio: 'pipe',
  });
  return {
    archive: join(output, 'voxel-strike-1.2.3-static.tar.gz'),
    checksum: join(output, 'voxel-strike-1.2.3-static.tar.gz.sha256'),
  };
}

test('creates a deterministic versioned archive with expected release contents', (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const first = packageFixture(root, join(root, 'first'));
  const future = new Date('2035-01-02T03:04:05Z');
  utimesSync(join(root, 'apps/game/dist/index.html'), future, future);
  const second = packageFixture(root, join(root, 'second'));

  assert.deepEqual(readFileSync(first.archive), readFileSync(second.archive));
  assert.equal(readFileSync(first.checksum, 'utf8'), readFileSync(second.checksum, 'utf8'));

  const listing = execFileSync('tar', ['-tzf', first.archive], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(listing.includes('voxel-strike-1.2.3/dist/index.html'));
  assert.ok(listing.includes('voxel-strike-1.2.3/dist/flight.html'));
  assert.ok(listing.includes('voxel-strike-1.2.3/dist/benchmark.html'));
  assert.ok(listing.includes('voxel-strike-1.2.3/dist/models.html'));
  assert.ok(listing.includes('voxel-strike-1.2.3/dist/assets/HavokPhysics-AbCd1234.wasm'));
  assert.ok(listing.includes('voxel-strike-1.2.3/README.md'));
  assert.ok(listing.includes('voxel-strike-1.2.3/RUN.md'));
  assert.ok(listing.includes('voxel-strike-1.2.3/compose.yaml'));
  assert.ok(listing.includes('voxel-strike-1.2.3/RELEASE.json'));
  assert.ok(listing.includes('voxel-strike-1.2.3/config/nginx/default.conf'));
  for (const path of ['LICENSE', 'dist/LICENSE']) {
    const license = execFileSync('tar', ['-xOzf', first.archive, `voxel-strike-1.2.3/${path}`], {
      encoding: 'utf8',
    });
    assert.equal(license, testLicense);
  }
  const compose = execFileSync('tar', ['-xOzf', first.archive, 'voxel-strike-1.2.3/compose.yaml'], {
    encoding: 'utf8',
  });
  assert.ok(compose.includes(testImage));
  assert.match(compose, /127\.0\.0\.1:/);
  assert.ok(compose.includes('networks:\n  local: {}'));
  assert.doesNotMatch(compose, /internal: true/);
  const provenance = JSON.parse(
    execFileSync('tar', ['-xOzf', first.archive, 'voxel-strike-1.2.3/RELEASE.json'], { encoding: 'utf8' }),
  );
  assert.deepEqual(provenance, {
    version: '1.2.3',
    tag: 'v1.2.3',
    sourceRevision: testRevision,
    serverImage: testImage,
  });

  execFileSync('sha256sum', ['-c', first.checksum], { cwd: join(root, 'first'), stdio: 'pipe' });
});

test('rejects version drift and incomplete builds', (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const mismatch = spawnSync('sh', [script, '1.2.4', join(root, 'out'), root], {
    encoding: 'utf8',
    env: { ...process.env, NGINX_IMAGE: testImage, SOURCE_REVISION: testRevision },
  });
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /does not match/);

  rmSync(join(root, 'apps/game/dist/models.html'));
  const incomplete = spawnSync('sh', [script, '1.2.3', join(root, 'out'), root], {
    encoding: 'utf8',
    env: { ...process.env, NGINX_IMAGE: testImage, SOURCE_REVISION: testRevision },
  });
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr, /Missing production build entry: apps\/game\/dist\/models\.html/);
});

test('rejects a production license that differs from the project license', (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, 'apps/game/dist/LICENSE'), 'Stale license fixture\n');

  const result = spawnSync('sh', [script, '1.2.3', join(root, 'out'), root], {
    encoding: 'utf8',
    env: { ...process.env, NGINX_IMAGE: testImage, SOURCE_REVISION: testRevision },
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /exact copy of the project LICENSE/);
});

test('requires a pinned server image and full source revision', (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const unpinned = spawnSync('sh', [script, '1.2.3', join(root, 'out'), root], {
    encoding: 'utf8',
    env: { ...process.env, NGINX_IMAGE: 'nginx:latest', SOURCE_REVISION: testRevision },
  });
  assert.notEqual(unpinned.status, 0);
  assert.match(unpinned.stderr, /pinned image digest/);
  const incompleteRevision = spawnSync('sh', [script, '1.2.3', join(root, 'out'), root], {
    encoding: 'utf8',
    env: { ...process.env, NGINX_IMAGE: testImage, SOURCE_REVISION: '123abc' },
  });
  assert.notEqual(incompleteRevision.status, 0);
  assert.match(incompleteRevision.stderr, /full Git commit SHA/);
});
