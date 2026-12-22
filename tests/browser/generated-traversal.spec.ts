import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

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

test('runs the versioned generated terrain workload with debris-only colliders and exports every phase', async ({
  page,
}, testInfo) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/benchmark.html?workload=generated&generator=1.36.0&colliders=manual');
  await expect(page.getByRole('heading', { name: 'Traversal range' })).toBeVisible();
  await expect(page.getByLabel('Terrain', { exact: true })).toHaveValue('1.36.0');
  await expect(page.getByLabel('Terrain colliders')).toHaveValue('manual');
  await page.getByRole('button', { name: 'Run traversal' }).click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 450_000 });
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const reportText = await readFile(await (await pending).path(), 'utf8');
  const report = JSON.parse(reportText) as TraversalReport;
  await writeFile(testInfo.outputPath('generated-traversal-report.json'), reportText);
  expect(report.schemaVersion).toBe(1);
  expect(report.workload).toMatchObject({ id: 'expanded-terrain-traversal-v1', mode: 'manual' });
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
});
