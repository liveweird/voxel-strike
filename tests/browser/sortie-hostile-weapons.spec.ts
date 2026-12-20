import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

interface ProjectileDiagnostic {
  readonly id: string;
  readonly ownerId: string;
  readonly kind: string;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly velocity: { readonly x: number; readonly y: number; readonly z: number };
  readonly ticksRemaining: number;
}

interface PerformanceDiagnostic {
  readonly descriptor: {
    readonly seed: number;
    readonly generatorVersion: string;
    readonly rulesVersion: string;
  };
  readonly endTick: number;
  readonly combat: { readonly activeProjectiles: readonly ProjectileDiagnostic[] };
  readonly presentation: { readonly combatEffects: { readonly activeRocketTrails: number } };
}

interface HostileWeaponScenario {
  readonly weapon: 'sam' | 'mortar';
  readonly trajectory: 'guided' | 'ballistic';
  readonly seed: number;
  readonly generator: '1.16.0' | '1.17.0';
  readonly standoff: number;
}

for (const scenario of [
  { weapon: 'sam', trajectory: 'guided', seed: 67, generator: '1.16.0', standoff: 25 },
  { weapon: 'mortar', trajectory: 'ballistic', seed: 42, generator: '1.17.0', standoff: 25 },
] satisfies readonly HostileWeaponScenario[]) {
  test(`shows the ${scenario.trajectory} ${scenario.weapon} attack and clears it on restart`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors = collectBrowserErrors(page);
    await page.clock.install();
    await page.goto(
      `/?seed=${scenario.seed}&difficulty=relaxed&generator=${scenario.generator}&rules=1.9.0&perf=1`,
    );
    await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute(
      'data-generator-version',
      scenario.generator,
    );
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.9.0');

    const launcher = page.locator(`.target-indicator[data-hostile-weapon="${scenario.weapon}"]`).first();
    await expect(launcher).toHaveAttribute('data-hostile-weapon', scenario.weapon);
    await expect(launcher).toHaveAttribute('title', /\S+/);
    const health = launcher.locator('.target-health');
    await expect(health).toHaveAttribute('aria-valuemax', /\d+/);
    await expect(health).toBeHidden();
    await expect(launcher).not.toHaveAttribute('data-air-lock');
    const threatId = await launcher.getAttribute('data-threat-id');
    expect(threatId).not.toBeNull();
    await pauseFlightClock(page);
    await page.locator('#game').focus();

    const observed = await approachUntilProjectile(page, launcher, threatId!, scenario);
    expect(observed.projectile.ownerId).toBe(threatId);
    expect(observed.projectile.kind).toBe(scenario.weapon);
    expect(observed.projectile.ticksRemaining).toBeGreaterThan(0);
    expect(vectorLength(observed.projectile.velocity)).toBeGreaterThan(0);
    if (scenario.weapon === 'sam') {
      expect(observed.report.presentation.combatEffects.activeRocketTrails).toBeGreaterThan(0);
    } else {
      expect(observed.projectile.velocity.y).toBeGreaterThan(0);
    }

    await page.getByRole('button', { name: 'Resume flight' }).click();
    await page.screenshot({ path: testInfo.outputPath(`${scenario.weapon}-attack.png`) });
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await page.clock.fastForward(17);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const restarted = await exportPausedPerformance(page);
    expect(restarted.combat.activeProjectiles).toEqual([]);
    expect(restarted.endTick).toBeLessThan(observed.report.endTick);
    await expect(launcher).toHaveAttribute('data-hostile-weapon', scenario.weapon);
    expect(errors, errors.join('\n')).toEqual([]);
    await page.clock.resume();
  });
}

async function approachUntilProjectile(
  page: Page,
  launcher: Locator,
  threatId: string,
  scenario: HostileWeaponScenario,
): Promise<{ report: PerformanceDiagnostic; projectile: ProjectileDiagnostic }> {
  const held = new Set<string>();
  try {
    for (let frame = 0; frame < 260; frame += 1) {
      expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await launcher.getAttribute('data-world-position'));
      const distance = horizontalDistance(pilot, target);
      const desired = distance > scenario.standoff ? movementKeys(pilot, target) : [];
      await updateKeys(page, held, desired);
      await page.clock.fastForward(140);
      if (distance > scenario.standoff + 4 || frame % 2 !== 1) continue;

      await updateKeys(page, held, []);
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      const report = await exportPausedPerformance(page);
      const projectile = [...report.combat.activeProjectiles]
        .reverse()
        .find(({ kind, ownerId }) => kind === scenario.weapon && ownerId === threatId);
      if (projectile) return { report, projectile };
      await page.getByRole('button', { name: 'Resume flight' }).click();
    }
  } finally {
    await updateKeys(page, held, []);
  }
  throw new Error(`No ${scenario.weapon} projectile was observed from the selected launcher.`);
}

async function exportPausedPerformance(page: Page): Promise<PerformanceDiagnostic> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as PerformanceDiagnostic;
}

function horizontalDistance(left: { x: number; z: number }, right: { x: number; z: number }): number {
  return Math.hypot(right.x - left.x, right.z - left.z);
}

function vectorLength(vector: { x: number; y: number; z: number }): number {
  return Math.hypot(vector.x, vector.y, vector.z);
}

function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}
