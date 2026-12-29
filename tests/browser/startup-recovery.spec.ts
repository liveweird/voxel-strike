import { expect, test, type Page } from '@playwright/test';

const pages = [
  {
    name: 'sortie',
    path: '/?seed=42',
    ready: '#sortie-status',
    text: 'In flight',
    failure: 'wasm',
    preserveSave: true,
  },
  {
    name: 'flight range',
    path: '/flight.html',
    ready: '#flight-status',
    text: 'In flight',
    failure: 'webgl',
    preserveSave: false,
  },
  {
    name: 'flight range Apache model',
    path: '/flight.html',
    ready: '#flight-status',
    text: 'In flight',
    failure: 'apache',
    preserveSave: false,
  },
  {
    name: 'performance range',
    path: '/benchmark.html',
    ready: '#status',
    text: 'Ready',
    failure: 'wasm',
    preserveSave: false,
  },
] as const;

for (const target of pages) {
  test(`reports ${target.name} startup failure and reloads without losing its URL`, async ({ page }) => {
    test.setTimeout(90_000);
    let savedSortie: { removedVoxels: string; rockets: string; tick: string } | undefined;
    if (target.preserveSave) savedSortie = await createSavedSortie(page, target.path);

    const assetRoute = target.failure === 'apache' ? /\/apache(?:-[^/]+)?\.glb$/ : '**/*.wasm';
    let blockedStartupAsset = false;
    if (target.failure !== 'webgl') {
      await page.route(assetRoute, async (route) => {
        blockedStartupAsset = true;
        await route.abort('failed');
      });
    } else {
      await page.addInitScript(() => {
        const originalGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args) {
          const graphicsContext = args[0] === 'webgl' || args[0] === 'webgl2';
          if (graphicsContext && sessionStorage.getItem('voxel-strike-test-webgl-ready') !== '1') {
            return null;
          }
          return Reflect.apply(originalGetContext, this, args);
        } as HTMLCanvasElement['getContext'];
      });
    }

    if (target.preserveSave) {
      await page.reload();
    } else {
      await page.goto(target.path);
    }
    await expect(page.locator('.startup-failure')).toBeVisible();
    await expect(page.locator('.startup-failure')).toHaveAttribute('open', '');
    await expect(page.locator('.startup-failure h1')).toHaveText('Unable to start Voxel Strike');
    await expect(page.locator('.startup-failure button')).toBeFocused();
    await expect(page.locator('main')).toHaveJSProperty('inert', true);
    if (target.failure !== 'webgl') expect(blockedStartupAsset).toBe(true);
    if (target.failure === 'apache') {
      await expect(page.locator('#startup-failure-message')).toContainText(
        'The Apache model could not load.',
      );
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.startup-failure')).toBeVisible();

    const expectedUrl = page.url();
    if (target.failure !== 'webgl') {
      await page.unroute(assetRoute);
    } else {
      await page.evaluate(() => sessionStorage.setItem('voxel-strike-test-webgl-ready', '1'));
    }
    const recoveryErrors: string[] = [];
    page.on('pageerror', (error) => recoveryErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') recoveryErrors.push(message.text());
    });
    await page.locator('.startup-failure button').click();
    await page.waitForURL(expectedUrl);
    await expect(page.locator('.startup-failure')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-startup', 'ready', { timeout: 45_000 });
    await expect(page.locator(target.ready)).toHaveText(target.text);
    if (savedSortie) {
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '42');
      await expect(page.locator('#terrain-edits')).toHaveAttribute(
        'data-removed-voxels',
        savedSortie.removedVoxels,
      );
      await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', savedSortie.rockets);
      await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', savedSortie.tick);
    }
    expect(recoveryErrors, recoveryErrors.join('\n')).toEqual([]);
  });
}

async function createSavedSortie(
  page: Page,
  path: string,
): Promise<{ removedVoxels: string; rockets: string; tick: string }> {
  await page.goto(path);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
  await page.mouse.move(605, 500);
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')))
    .toBeLessThan(28);
  await page.mouse.up({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels')), {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');

  return {
    removedVoxels: (await page.locator('#terrain-edits').getAttribute('data-removed-voxels'))!,
    rockets: (await page.locator('#rockets').getAttribute('data-resource-rockets'))!,
    tick: (await page.locator('#save-state').getAttribute('data-saved-tick'))!,
  };
}
