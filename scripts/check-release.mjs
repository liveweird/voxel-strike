import { readFileSync } from 'node:fs';

const tag = process.argv[2];
if (!tag?.match(/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/)) {
  console.error('Usage: pnpm release:check vMAJOR.MINOR.PATCH');
  process.exit(1);
}

const version = tag.slice(1);
for (const path of ['package.json', 'apps/game/package.json']) {
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  if (manifest.version !== version) {
    console.error(`${path} has version ${manifest.version}; expected ${version}`);
    process.exitCode = 1;
  }
}

const changelog = readFileSync('CHANGELOG.md', 'utf8');
if (!changelog.split('\n').some((line) => line.startsWith(`## [${version}] - `))) {
  console.error(`CHANGELOG.md is missing the released version ${version}`);
  process.exitCode = 1;
}

if (!process.exitCode) console.log(`Release ${tag} matches both package versions and the changelog.`);
