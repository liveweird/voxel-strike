import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// The dedicated hosted job exercises every traversal frame using a smaller
// software-rendered viewport. Native benchmarking keeps its existing viewport.
const hostedTraversal = process.env.CI === 'true';
test.use({ video: 'off' });

interface TraversalReport {
  readonly schemaVersion: number;
  readonly workload: {
    readonly id: string;
    readonly mode: string;
    readonly totalFrames: number;
    readonly phases: readonly { readonly id: string; readonly frameCount: number }[];
  };
  readonly initial: { readonly activeColliders: number; readonly residentMeshes: number };
  readonly final: { readonly activeColliders: number; readonly allocatedDebris: number };
  readonly afterDebrisReset: { readonly activeColliders: number; readonly allocatedDebris: number };
  readonly disposed: { readonly activeColliders: number; readonly residentMeshes: number };
  readonly phases: readonly {
    readonly id: string;
    readonly samples: readonly { readonly activeColliders: number; readonly debrisBodies: number }[];
    readonly blast?: { readonly removedVoxels: number; readonly dirtyChunks: number };
  }[];
}

for (const fixture of [
  { size: 256, generator: '1.36.0', id: 'expanded-terrain-traversal-v1' },
  { size: 512, generator: '1.48.0', id: 'large-terrain-traversal-v1' },
] as const) {
  test(
    `runs a generated ${fixture.size} traversal with real debris-region collision and cleanup`,
    { tag: '@generated-traversal' },
    async ({ page }, testInfo) => {
      const completionTimeout = hostedTraversal
        ? fixture.size === 512
          ? 1_800_000
          : 1_200_000
        : fixture.size === 512
          ? 850_000
          : 450_000;
      test.setTimeout(completionTimeout + 60_000);
      if (hostedTraversal) await page.setViewportSize({ width: 960, height: 540 });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto(`/benchmark.html?workload=generated&generator=${fixture.generator}&colliders=manual`);
      await expect(page.getByRole('heading', { name: 'Traversal range' })).toBeVisible();
      await expect(page.getByLabel('Terrain', { exact: true })).toHaveValue(fixture.generator);
      await expect(page.getByLabel('Terrain colliders')).toHaveValue('manual');
      await page.getByRole('button', { name: 'Run traversal' }).click();
      let lastReported = 0;
      await expect
        .poll(
          async () => {
            const status = await page.locator('#status').textContent();
            const progress = await page.locator('#generated-progress').textContent();
            const rendered = Number(progress?.split('/')[0]);
            if (hostedTraversal && Number.isFinite(rendered) && rendered - lastReported >= 300) {
              lastReported = rendered;
              console.log(`Generated ${fixture.size} traversal: ${progress} frames (${status})`);
            }
            return status;
          },
          { timeout: completionTimeout, intervals: [1000, 5000, 10000] },
        )
        .toBe('Complete');
      const pending = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export JSON' }).click();
      const reportText = await readFile(await (await pending).path(), 'utf8');
      const report = JSON.parse(reportText) as TraversalReport;
      await writeFile(testInfo.outputPath('generated-traversal-report.json'), reportText);
      expect(report.schemaVersion).toBe(1);
      expect(report.workload).toMatchObject({ id: fixture.id, mode: 'manual' });
      expect(report.initial.activeColliders).toBe(0);
      expect(report.initial.residentMeshes).toBeGreaterThan(0);
      expect(report.phases.map(({ id }) => id)).toEqual(report.workload.phases.map(({ id }) => id));
      expect(report.phases.reduce((count, phase) => count + phase.samples.length, 0)).toBe(
        report.workload.totalFrames,
      );
      const blasts = report.phases.filter(({ blast }) => blast !== undefined);
      expect(blasts).toHaveLength(2);
      for (const phase of blasts) {
        expect(phase.blast!.removedVoxels).toBeGreaterThan(0);
        expect(phase.blast!.dirtyChunks).toBeGreaterThan(0);
        expect(
          phase.samples.some(({ activeColliders, debrisBodies }) => activeColliders > 0 && debrisBodies > 0),
        ).toBe(true);
      }
      expect(report.final.allocatedDebris).toBeGreaterThan(0);
      expect(report.afterDebrisReset).toMatchObject({ activeColliders: 0, allocatedDebris: 0 });
      expect(report.disposed).toMatchObject({ activeColliders: 0, residentMeshes: 0 });
      expect(errors, errors.join('\n')).toEqual([]);
    },
  );
}
