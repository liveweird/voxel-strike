/* global document, window, MutationObserver, requestAnimationFrame */
import { chromium, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';

// Fixed diagnostic workload. Inputs exercise compact and high-entropy canonical replays.
const source = JSON.parse(
  await readFile(new URL('../apps/game/src/game/fixtures/v120-scout-terrain.json', import.meta.url), 'utf8'),
).save;
const idle = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};
const aimed = { ...idle, flight: { ...idle.flight, aim: { x: 1, z: 0 } } };
const variants = [
  { name: 'short idle', ticks: 120, runs: [{ count: 120, input: idle }] },
  { name: 'five minute idle', ticks: 18_000, runs: [{ count: 18_000, input: idle }] },
  {
    name: 'five minute continuous aim',
    ticks: 18_000,
    runs: Array.from({ length: 18_000 }, (_, index) => ({ count: 1, input: index % 2 === 0 ? idle : aimed })),
  },
];
const output = process.argv[2] ?? '/output/replay-restore.json';
if (!isAbsolute(output))
  throw new Error('Provide an absolute output path inside a mounted container directory.');
const url = new URL(process.env.VOXEL_STRIKE_TEST_URL ?? 'http://production:8080');
url.search = new URLSearchParams({
  seed: String(source.seed),
  difficulty: source.difficulty,
  perf: '1',
}).toString();
const results = [];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
  const browserErrors = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
  });
  await page.goto(url.href);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  const download = page.waitForEvent('download');
  await page.locator('#performance-panel [data-export-performance]').click();
  const metadata = JSON.parse(await readFile(await (await download).path(), 'utf8')).runtime;

  for (let repetition = 1; repetition <= 3; repetition += 1) {
    for (const variant of repetition === 2 ? [...variants].reverse() : variants) {
      const save = { ...source, lastTick: variant.ticks, commandRuns: variant.runs };
      const buffer = Buffer.from(JSON.stringify(save));
      await instrumentImport(page);
      await page.locator('#save-file').setInputFiles({
        name: 'profile.json',
        mimeType: 'application/json',
        buffer,
      });
      await page.waitForFunction(() => window.replayMeasurement !== null, undefined, { timeout: 60_000 });
      await expect(page.locator('#save-error')).toBeHidden();
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
      await expect
        .poll(async () => Number(await page.locator('#save-state').getAttribute('data-saved-tick')))
        .toBeGreaterThanOrEqual(variant.ticks);
      await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
      const measurement = await page.evaluate(() => window.replayMeasurement);
      results.push({
        name: variant.name,
        repetition,
        ticks: variant.ticks,
        commandRuns: variant.runs.length,
        bytes: buffer.length,
        ...measurement,
      });
      process.stderr.write(
        `${variant.name} #${repetition}: ${measurement.totalMs.toFixed(1)} ms, ${measurement.progress.length} progress observations, ${measurement.longTasks.length} long tasks\n`,
      );
    }
  }
  if (browserErrors.length > 0) throw new Error(browserErrors.join('\n'));
  await mkdir(dirname(output), { recursive: true });
  await writeFile(
    output,
    `${JSON.stringify({ gameVersion: metadata.gameVersion, source: source.generatorVersion, metadata, results }, null, 2)}\n`,
  );
} finally {
  await browser.close();
}

// Observes ordinary browser activity through existing UI, without public game debug hooks.
async function instrumentImport(page) {
  await page.evaluate(() => {
    const loading = document.querySelector('#loading');
    const file = document.querySelector('#save-file');
    window.replayMeasurement = null;
    file.addEventListener(
      'change',
      () => {
        const startedAt = performance.now();
        const progress = [];
        const frames = [];
        const longTasks = [];
        let active = true;
        let shown = false;
        let last = startedAt;
        const taskObserver = new PerformanceObserver((list) => {
          longTasks.push(...list.getEntries().map(({ startTime, duration }) => ({ startTime, duration })));
        });
        taskObserver.observe({ type: 'longtask' });
        const measureFrame = (time) => {
          if (!active) return;
          if (time >= last) frames.push(time - last);
          last = Math.max(last, time);
          requestAnimationFrame(measureFrame);
        };
        requestAnimationFrame(measureFrame);
        const observer = new MutationObserver(() => {
          if (!loading.hidden) {
            shown = true;
            progress.push({ atMs: performance.now() - startedAt, text: loading.textContent });
          } else if (shown) {
            const endedAt = performance.now();
            active = false;
            observer.disconnect();
            // Collect the final synchronous scene-installation task after it is delivered.
            setTimeout(() => {
              longTasks.push(
                ...taskObserver.takeRecords().map(({ startTime, duration }) => ({ startTime, duration })),
              );
              taskObserver.disconnect();
              window.replayMeasurement = {
                totalMs: endedAt - startedAt,
                progress,
                frames,
                longTasks: longTasks.filter(
                  (task) => task.startTime + task.duration >= startedAt && task.startTime < endedAt,
                ),
              };
            }, 100);
          }
        });
        observer.observe(loading, {
          attributes: true,
          attributeFilter: ['hidden'],
          childList: true,
          characterData: true,
          subtree: true,
        });
      },
      { capture: true, once: true },
    );
  });
}
