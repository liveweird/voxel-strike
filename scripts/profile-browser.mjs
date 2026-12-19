import { chromium } from '@playwright/test';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROFILES = new Set(['prototype', 'representative']);
const BODY_TARGETS = new Set([100, 300, 500, 1000]);
const CHUNK_EDGES = new Set([16, 32]);
const DEFAULT_TIMEOUT_MS = 60_000;

export function parseProfileOptions(arguments_, environment = process.env) {
  const values = new Map();
  for (let index = 0; index < arguments_.length; index += 1) {
    const option = arguments_[index];
    if (option === '--help') return { help: true };
    if (!option?.startsWith('--')) throw new Error(`Unexpected argument ${String(option)}.`);
    if (values.has(option)) throw new Error(`Option ${option} may only be specified once.`);
    const value = arguments_[index + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Option ${option} requires a value.`);
    values.set(option, value);
    index += 1;
  }

  const known = new Set([
    '--profile',
    '--bodies',
    '--chunks',
    '--repetitions',
    '--output',
    '--timeout-ms',
    '--url',
  ]);
  for (const option of values.keys()) {
    if (!known.has(option)) throw new Error(`Unknown option ${option}.`);
  }

  const profile = values.get('--profile') ?? 'representative';
  if (!PROFILES.has(profile)) throw new Error('--profile must be prototype or representative.');
  const bodies = parseIntegerList(values.get('--bodies') ?? '100,300,500,1000', BODY_TARGETS, '--bodies');
  const chunks = parseIntegerList(values.get('--chunks') ?? '16,32', CHUNK_EDGES, '--chunks');
  const repetitions = parseBoundedInteger(values.get('--repetitions') ?? '1', 1, 5, '--repetitions');
  const timeoutMs = parseBoundedInteger(
    values.get('--timeout-ms') ?? String(DEFAULT_TIMEOUT_MS),
    15_000,
    180_000,
    '--timeout-ms',
  );
  const output = values.get('--output') ?? '/output/voxel-strike-browser-profile.json';
  if (!isAbsolute(output))
    throw new Error('--output must be an absolute path inside a mounted container directory.');
  const baseUrl = values.get('--url') ?? environment.VOXEL_STRIKE_TEST_URL ?? 'http://production:8080';
  const parsedUrl = new URL(baseUrl);
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('--url must use HTTP or HTTPS.');
  }

  return {
    help: false,
    profile,
    bodies,
    chunks,
    repetitions,
    output,
    timeoutMs,
    baseUrl: parsedUrl.toString().replace(/\/$/, ''),
  };
}

export function planProfileRuns(options) {
  return options.bodies.flatMap((bodyTarget) =>
    options.chunks.flatMap((chunkEdgeVoxels) =>
      Array.from({ length: options.repetitions }, (_, repetition) => ({
        profile: options.profile,
        bodyTarget,
        chunkEdgeVoxels,
        repetition: repetition + 1,
      })),
    ),
  );
}

export function validateProfileExport(payload, plan) {
  if (!isRecord(payload) || payload.benchmark !== 'voxel-strike-stack-validation') {
    throw new Error('Downloaded file is not a Voxel Strike stack-validation export.');
  }
  if (!Array.isArray(payload.results) || payload.results.length !== plan.length) {
    throw new Error(`Expected ${plan.length} exported runs, received ${String(payload.results?.length)}.`);
  }
  for (const [index, expected] of plan.entries()) {
    const run = payload.results[index];
    if (!isRecord(run) || run.profile !== expected.profile || run.bodyTarget !== expected.bodyTarget) {
      throw new Error(`Exported run ${index + 1} does not match the requested profile and body target.`);
    }
    const workload = run.workload;
    if (!isRecord(workload) || workload.chunkEdgeVoxels !== expected.chunkEdgeVoxels) {
      throw new Error(`Exported run ${index + 1} does not match chunk edge ${expected.chunkEdgeVoxels}.`);
    }
    if (
      typeof workload.id !== 'string' ||
      !workload.id.includes(`-${expected.profile}-`) ||
      !workload.id.endsWith(`-bodies-${expected.bodyTarget}-chunk-${expected.chunkEdgeVoxels}`)
    ) {
      throw new Error(`Exported run ${index + 1} has an unexpected workload identity.`);
    }
    if (!Array.isArray(run.bursts) || run.bursts.length === 0) {
      throw new Error(`Exported run ${index + 1} contains no completed bursts.`);
    }
    const runtime = run.runtime;
    const webGL = isRecord(runtime) ? runtime.webGL : undefined;
    if (
      !isRecord(runtime) ||
      typeof runtime.gameVersion !== 'string' ||
      !/^\d+\.\d+\.\d+$/.test(runtime.gameVersion) ||
      typeof runtime.userAgent !== 'string' ||
      !isRecord(webGL) ||
      webGL.majorVersion !== 2 ||
      typeof webGL.renderer !== 'string'
    ) {
      throw new Error(`Exported run ${index + 1} is missing valid browser runtime metadata.`);
    }
    if (!isRecord(run.frameMs) || !isPositiveInteger(run.frameMs.samples)) {
      throw new Error(`Exported run ${index + 1} contains no frame samples.`);
    }
    if (!isRecord(run.physicsMs) || !isPositiveInteger(run.physicsMs.samples)) {
      throw new Error(`Exported run ${index + 1} contains no physics samples.`);
    }
  }
  return payload;
}

export async function runBrowserProfile(options) {
  const plan = planProfileRuns(options);
  const browserErrors = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
    page.on('console', (message) => {
      if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => browserErrors.push(`page: ${error.message}`));

    await page.goto(`${options.baseUrl}/benchmark.html`, {
      waitUntil: 'domcontentloaded',
      timeout: options.timeoutMs,
    });
    await waitForText(page, '#status', 'Ready', options.timeoutMs);
    await page.locator('#runtime').filter({ hasText: 'WebGL' }).waitFor({ timeout: options.timeoutMs });

    for (const [index, run] of plan.entries()) {
      throwBrowserErrors(browserErrors);
      await page.locator(`[data-world-profile="${run.profile}"]`).click();
      await page.locator(`[data-chunk-edge="${run.chunkEdgeVoxels}"]`).click();
      await waitForText(page, '#status', 'Ready', options.timeoutMs);
      await page.locator(`[data-body-count="${run.bodyTarget}"]`).click();
      await waitForText(page, '#status', `Running ${run.bodyTarget}`, options.timeoutMs);
      await waitForText(page, '#status', 'Complete', options.timeoutMs);
      await waitForText(
        page,
        '#run-count',
        `${index + 1} completed ${index === 0 ? 'run' : 'runs'}`,
        options.timeoutMs,
      );
      throwBrowserErrors(browserErrors);
      process.stderr.write(
        `Completed ${index + 1}/${plan.length}: ${run.profile}, ${run.bodyTarget} bodies, ${run.chunkEdgeVoxels}³ chunks, repetition ${run.repetition}.\n`,
      );
    }

    const pendingDownload = page.waitForEvent('download', { timeout: options.timeoutMs });
    await page.locator('#export-results').click();
    const download = await pendingDownload;
    const downloadPath = await download.path();
    if (!downloadPath) throw new Error('Browser benchmark export was not written.');
    const payload = validateProfileExport(JSON.parse(await readFile(downloadPath, 'utf8')), plan);
    throwBrowserErrors(browserErrors);
    await writeAtomicJson(options.output, payload);
    process.stderr.write(
      `Wrote ${plan.length} validated runs to ${options.output}. Container rendering supports functional and CPU-side comparisons. Use desktop graphics hardware for GPU measurements.\n`,
    );
  } finally {
    await browser.close();
  }
}

async function waitForText(page, selector, text, timeout) {
  await page.locator(selector).filter({ hasText: text }).waitFor({ timeout });
}

async function writeAtomicJson(output, payload) {
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(payload, null, 2)}\n`, { flag: 'wx' });
  await rename(temporary, output);
}

function parseIntegerList(value, allowed, option) {
  const fields = value.split(',');
  if (fields.length === 0 || fields.some((field) => !/^\d+$/.test(field))) {
    throw new Error(`${option} must be a comma-separated integer list.`);
  }
  const parsed = fields.map(Number);
  if (new Set(parsed).size !== parsed.length) throw new Error(`${option} cannot contain duplicates.`);
  if (parsed.some((item) => !allowed.has(item))) {
    throw new Error(`${option} contains an unsupported value.`);
  }
  return parsed;
}

function parseBoundedInteger(value, minimum, maximum, option) {
  if (!/^\d+$/.test(value)) throw new Error(`${option} must be an integer.`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${option} must be between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function throwBrowserErrors(errors) {
  if (errors.length > 0) throw new Error(`Browser errors:\n${errors.join('\n')}`);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null;
}

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function usage() {
  return `Usage: node scripts/profile-browser.mjs [options]

Options:
  --profile prototype|representative   World fixture (default: representative)
  --bodies 100,300,500,1000           Body targets in run order
  --chunks 16,32                       Chunk edges in run order
  --repetitions 1..5                   Repetitions per body/chunk pair (default: 1)
  --output /output/results.json        Absolute path in a mounted output directory
  --timeout-ms 15000..180000           Per-navigation and per-run timeout
  --url http://production:8080         Running benchmark server
  --help                               Show this help

Run order is bodies, then chunk edges, then repetitions. The output is the validated
browser export. Container rendering supports functional and CPU-side comparisons;
record target-GPU measurements separately in a hardware-accelerated desktop browser.
`;
}

const executedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : undefined;
if (executedPath === import.meta.url) {
  try {
    const options = parseProfileOptions(process.argv.slice(2));
    if (options.help) process.stdout.write(usage());
    else await runBrowserProfile(options);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
