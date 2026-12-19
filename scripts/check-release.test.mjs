import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-release.mjs', import.meta.url));

function fixture(context, contractsVersion = '0.2.0', changelog = '## [0.2.0] - 2026-12-19\n') {
  const directory = mkdtempSync(join(tmpdir(), 'voxel-strike-release-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));

  mkdirSync(join(directory, 'apps', 'game'), { recursive: true });
  mkdirSync(join(directory, 'packages', 'contracts'), { recursive: true });
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ version: '0.2.0' }));
  writeFileSync(join(directory, 'apps', 'game', 'package.json'), JSON.stringify({ version: '0.2.0' }));
  writeFileSync(
    join(directory, 'packages', 'contracts', 'package.json'),
    JSON.stringify({ version: contractsVersion }),
  );
  writeFileSync(join(directory, 'CHANGELOG.md'), changelog);
  return directory;
}

function check(directory, tag) {
  return spawnSync(process.execPath, [script, tag], { cwd: directory, encoding: 'utf8' });
}

test('accepts a release matching every workspace manifest and the changelog', (context) => {
  const result = check(fixture(context), 'v0.2.0');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /all 3 package versions/);
});

test('rejects a workspace package whose version differs from the release', (context) => {
  const result = check(fixture(context, '0.1.0'), 'v0.2.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /packages\/contracts\/package\.json/);
});

test('rejects a missing changelog release heading', (context) => {
  const result = check(fixture(context, '0.2.0', '## [Unreleased]\n'), 'v0.2.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CHANGELOG\.md is missing/);
});

test('rejects a tag outside the documented release tag format', (context) => {
  const result = check(fixture(context), '0.2.0');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /vMAJOR\.MINOR\.PATCH/);
});
