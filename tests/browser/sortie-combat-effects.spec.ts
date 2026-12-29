import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { pauseFlightClock } from './flight-driver';

interface EffectsDiagnostic {
  supported: boolean;
  activeExplosions: number;
  activeImpacts: number;
  activeTracers: number;
  activeRocketTrails: number;
  activeWrecks: number;
  particleSystems: number;
  activeParticles: number;
  explosionParticles: number;
}

interface PresentationDiagnostic {
  meshes: number;
  textures: number;
  particleSystems: number;
  combatEffects: EffectsDiagnostic;
}

async function capturePausedPresentation(page: Page): Promise<PresentationDiagnostic> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const exported = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as {
    presentation: PresentationDiagnostic;
  };
  return exported.presentation;
}

async function pauseAndCapture(page: Page): Promise<PresentationDiagnostic> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.clock.fastForward(17);
  return capturePausedPresentation(page);
}

test('rocket effects follow combat, freeze on pause, expire and release on restart', async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.text().includes('Using the procedural Apache')) {
      errors.push(message.text());
    }
  });
  const airframe = page.waitForResponse((response) =>
    /\/apache(?:-[^/]+)?\.glb$/.test(new URL(response.url()).pathname),
  );
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.6.0&rules=1.4.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  const airframeResponse = await airframe;
  expect(airframeResponse.ok()).toBe(true);
  expect((await airframeResponse.body()).toString('ascii', 0, 4)).toBe('glTF');
  await pauseFlightClock(page);
  const baseline = await pauseAndCapture(page);
  expect(baseline.combatEffects.supported).toBe(true);
  expect(baseline.combatEffects.particleSystems).toBe(0);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.locator('#performance-panel summary').click();

  await page.mouse.move(605, 500);
  await page.clock.fastForward(17);
  await page.mouse.down({ button: 'right' });
  try {
    await page.clock.fastForward(17);
  } finally {
    await page.mouse.up({ button: 'right' });
  }
  // Allow the newly allocated GPU particle shaders to become ready while the rocket is airborne.
  for (let frame = 0; frame < 5; frame += 1) await page.clock.fastForward(17);
  await page.screenshot({ path: testInfo.outputPath('rocket-launch.png') });
  const trail = await pauseAndCapture(page);
  expect(trail.combatEffects.activeRocketTrails).toBe(1);
  expect(trail.combatEffects.particleSystems).toBeGreaterThan(0);
  expect(trail.combatEffects.activeParticles).toBeGreaterThan(0);
  await page.clock.fastForward(500);
  expect((await capturePausedPresentation(page)).combatEffects).toEqual(trail.combatEffects);

  await page.getByRole('button', { name: 'Resume flight' }).click();
  let removed = 0;
  for (let frame = 0; frame < 60; frame += 1) {
    await page.clock.fastForward(17);
    removed = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
    if (removed > 0) break;
  }
  expect(removed).toBeGreaterThan(0);
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', '15');
  await page.screenshot({ path: testInfo.outputPath('rocket-impact.png') });
  const impact = await pauseAndCapture(page);
  expect(impact.combatEffects.activeExplosions).toBe(1);
  expect(impact.combatEffects.activeRocketTrails).toBe(0);
  expect(impact.combatEffects.particleSystems).toBeGreaterThan(0);
  expect(impact.combatEffects.activeParticles).toBeGreaterThan(0);
  await page.clock.fastForward(500);
  expect((await capturePausedPresentation(page)).combatEffects).toEqual(impact.combatEffects);

  await page.getByRole('button', { name: 'Resume flight' }).click();
  for (let frame = 0; frame < 7; frame += 1) await page.clock.fastForward(100);
  await page.screenshot({ path: testInfo.outputPath('rocket-smoke.png') });
  const smoke = await pauseAndCapture(page);
  expect(smoke.combatEffects.explosionParticles).toBeGreaterThan(0);
  expect(smoke.combatEffects.activeExplosions).toBe(0);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  for (let frame = 0; frame < 30; frame += 1) await page.clock.fastForward(100);
  const drained = await pauseAndCapture(page);
  expect(drained.combatEffects).toMatchObject({
    activeExplosions: 0,
    activeRocketTrails: 0,
    particleSystems: 0,
    activeParticles: 0,
    explosionParticles: 0,
  });

  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  const reset = await pauseAndCapture(page);
  expect(reset).toEqual(baseline);
  expect(errors).toEqual([]);
  await page.clock.resume();
});
