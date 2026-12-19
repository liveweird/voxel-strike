import { expect, test, type Page } from '@playwright/test';

interface Position {
  x: number;
  y: number;
  z: number;
}

function parsePosition(value: string | null): Position {
  const [x, y, z] = (value ?? '').split(',').map(Number);
  if (![x, y, z].every(Number.isFinite)) throw new Error(`Missing visible coordinates: ${value}`);
  return { x: x!, y: y!, z: z! };
}

function movementKeys(from: Position, to: Position): string[] {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const right = -dx - dz;
  const forward = -dx + dz;
  const keys: string[] = [];
  if (Math.abs(right) > Math.abs(forward) * 0.414) keys.push(right > 0 ? 'd' : 'a');
  if (Math.abs(forward) > Math.abs(right) * 0.414) keys.push(forward > 0 ? 'w' : 's');
  return keys;
}

async function updateKeys(page: Page, held: Set<string>, desired: readonly string[]): Promise<void> {
  for (const key of [...held]) {
    if (!desired.includes(key)) {
      await page.keyboard.up(key);
      held.delete(key);
    }
  }
  for (const key of desired) {
    if (!held.has(key)) {
      await page.keyboard.down(key);
      held.add(key);
    }
  }
}

test('completes a generated sortie through visible controls and reaches the success debrief', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  // Control browser time so the same input sequence can run on slow software renderers.
  // Every clock advance runs the ordinary render loop and its bounded fixed-tick catch-up.
  await page.clock.install();
  await page.goto('/?seed=42');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

  const held = new Set<string>();
  let primary = false;
  let secondary = false;
  try {
    for (let frame = 0; frame < 520; frame += 1) {
      const status = await page.locator('#sortie-status').getAttribute('data-sortie-status');
      if (status !== 'active') break;
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const waypoint = parsePosition(
        await page.locator('#waypoint-name').getAttribute('data-waypoint-position'),
      );
      const waypointId = await page.locator('#waypoint-name').getAttribute('data-waypoint-id');
      const target = page.locator(`.target-indicator[data-threat-id="${waypointId}"]`);
      const distance = Math.hypot(waypoint.x - position.x, waypoint.z - position.z);
      const fighting = (await target.count()) > 0;
      let desired: string[] = [];
      let firePrimary = false;
      let fireSecondary = false;
      if (fighting) {
        if (distance > 26) desired = movementKeys(position, waypoint);
        else if (distance < 12) desired = movementKeys(waypoint, position);
        const box = await target.boundingBox();
        if (box && distance < 55) {
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          firePrimary = true;
          fireSecondary = distance > 12 && Number(await target.getAttribute('data-armor')) >= 50;
        } else if (distance > 12) {
          desired = movementKeys(position, waypoint);
        }
      } else {
        const hover = distance < 14;
        if (distance > 3) desired = movementKeys(position, waypoint);
        if (hover) desired.push('Space', 'e');
      }
      await updateKeys(page, held, desired);
      if (firePrimary !== primary) {
        if (firePrimary) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        primary = firePrimary;
      }
      if (fireSecondary !== secondary) {
        if (fireSecondary) await page.mouse.down({ button: 'right' });
        else await page.mouse.up({ button: 'right' });
        secondary = fireSecondary;
      }
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (primary) await page.mouse.up({ button: 'left' });
    if (secondary) await page.mouse.up({ button: 'right' });
    await page.clock.resume();
  }
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'succeeded');
  await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
  await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath('sortie-complete.png') });
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const terminalTick = await page.locator('#save-state').getAttribute('data-saved-tick');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
  await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(3);
  await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', terminalTick!);
  await page.getByRole('button', { name: 'Restart sortie' }).click();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '42');
  await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '100');
  await page.getByRole('button', { name: 'Random sortie seed' }).click();
  await expect(page.locator('#sortie-status')).not.toHaveAttribute('data-seed', '42');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('enemy fire can end a sortie and the failed debrief offers a fresh attempt', async ({ page }) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.goto('/?seed=42');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const held = new Set<string>();
  try {
    for (let frame = 0; frame < 360; frame += 1) {
      if ((await page.locator('#sortie-status').getAttribute('data-sortie-status')) !== 'active') break;
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const waypoint = parsePosition(
        await page.locator('#waypoint-name').getAttribute('data-waypoint-position'),
      );
      const distance = Math.hypot(waypoint.x - position.x, waypoint.z - position.z);
      // Enter the defense perimeter and hold position without firing back.
      await updateKeys(page, held, distance > 12 ? movementKeys(position, waypoint) : []);
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
    await page.clock.resume();
  }
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'failed');
  await expect(page.getByRole('dialog', { name: 'Aircraft destroyed' })).toBeVisible();
  await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '0');
  await page.getByRole('button', { name: 'Restart sortie' }).click();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
  await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '100');
});
