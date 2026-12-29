import { expect, test, type Locator } from '@playwright/test';

async function measureTacticalMapLayout(map: Locator) {
  return map.evaluate((element) => {
    const mapBounds = element.getBoundingClientRect();
    const missionElement = document.querySelector('.mission-panel');
    const legendElement = element.querySelector('.map-legend');
    if (!(missionElement instanceof HTMLElement)) throw new Error('Missing mission panel');
    if (!(legendElement instanceof HTMLElement)) throw new Error('Missing tactical map legend');
    const missionBounds = missionElement.getBoundingClientRect();
    const legendBounds = legendElement.getBoundingClientRect();
    return {
      mapInsideViewport:
        mapBounds.left >= 0 &&
        mapBounds.top >= 0 &&
        mapBounds.right <= window.innerWidth &&
        mapBounds.bottom <= window.innerHeight,
      legendContained:
        legendBounds.left >= mapBounds.left &&
        legendBounds.right <= mapBounds.right &&
        legendElement.scrollWidth <= legendElement.clientWidth + 1,
      missionMapSeparated:
        mapBounds.top >= missionBounds.bottom + 4 || mapBounds.left >= missionBounds.right + 4,
      measurements: {
        mapLeft: mapBounds.left,
        mapRight: mapBounds.right,
        legendLeft: legendBounds.left,
        legendRight: legendBounds.right,
        mapTop: mapBounds.top,
        missionBottom: missionBounds.bottom,
        legendClientWidth: legendElement.clientWidth,
        legendScrollWidth: legendElement.scrollWidth,
      },
    };
  });
}

async function expectTacticalMapLayout(map: Locator): Promise<void> {
  const containment = await measureTacticalMapLayout(map);
  expect(containment, JSON.stringify(containment.measurements)).toMatchObject({
    mapInsideViewport: true,
    legendContained: true,
    missionMapSeparated: true,
  });
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1024, height: 600 },
] as const) {
  test(`keeps tactical marker meanings readable at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.setViewportSize(viewport);
    await page.goto('/?seed=67');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
      timeout: 45_000,
    });
    await expect(page.locator('#mission-mode')).toContainText('Compact');

    const map = page.locator('.tactical-map');
    const legend = page.locator('.map-legend');
    await expect(map).toBeVisible();
    await expect(legend.locator('.key:visible')).toHaveCount(8);
    await expect(page.locator('#air-key')).toBeVisible();
    await expect(page.locator('#explosive-key')).toBeHidden();
    await expect(page.locator('#map')).not.toHaveAccessibleName(/explosive infrastructure/);
    await expect(legend).toContainText('Waypoint');
    await expect(legend).toContainText('Threat');
    await expect(legend).toContainText('Objective');
    await expect(legend).toContainText('Extract');
    await expect(legend).toContainText('Supply');
    await expect(page.locator('#waypoint-name')).toHaveAttribute('data-waypoint-id', /turret-/);
    await expect(page.locator('#waypoint-name')).toHaveText('Scud-B');

    await expectTacticalMapLayout(map);

    await page.screenshot({
      path: testInfo.outputPath(`tactical-map-${viewport.width}x${viewport.height}.png`),
    });
    await page.goto('/?seed=67&generator=1.24.0&rules=1.11.0');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-battlefield-size', 'expanded', {
      timeout: 90_000,
    });
    await expect(page.locator('#mission-mode')).toContainText('Expanded');
    await expectTacticalMapLayout(map);

    await page.goto('/?seed=67&generator=1.36.0&rules=1.12.0');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.36.0', {
      timeout: 90_000,
    });
    await expect(page.locator('#explosive-key')).toBeVisible();
    await expect(page.locator('#map')).toHaveAccessibleName(/explosive infrastructure/);
    await expectTacticalMapLayout(map);

    await page.goto('/?seed=67&generator=1.40.0&rules=1.13.0');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.40.0', {
      timeout: 90_000,
    });
    await expect(page.locator('#objective-list li')).toHaveCount(5);
    await expect(page.locator('#objective-list li[data-objective-status="locked"]')).toHaveCount(3);
    await expectTacticalMapLayout(map);
    await page.screenshot({
      path: testInfo.outputPath(`installation-objectives-${viewport.width}x${viewport.height}.png`),
    });

    if (viewport.width === 1280) {
      await page.goto('/?seed=43&generator=1.6.0&rules=1.4.0');
      await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
      await expect(legend.locator('.key:visible')).toHaveCount(7);
      await expect(page.locator('#air-key')).toBeHidden();
      await expect(page.locator('.target-indicator[data-threat-kind="helicopter"]')).toHaveCount(0);
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });
}
