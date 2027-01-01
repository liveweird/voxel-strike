import { expect, test, type Page } from '@playwright/test';

const viewports = [
  {
    width: 1440,
    height: 900,
    visible: ['.brand', '.mission-panel', '.resources', '.tactical-map', '.actions', '.controls-hint'],
    hidden: [],
  },
  {
    width: 1024,
    height: 600,
    visible: ['.brand', '.mission-panel', '.resources', '.tactical-map', '.actions'],
    hidden: ['.controls-hint'],
  },
  {
    width: 760,
    height: 600,
    visible: ['.brand', '.mission-panel', '.resources', '.actions'],
    hidden: ['.tactical-map', '.controls-hint'],
  },
] as const;

test('keeps the primary desktop HUD and pause controls usable at representative boundaries', async ({
  page,
}) => {
  // Allow the same three pause/resume cycles as the training check on the hosted software renderer.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?seed=42');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.locator('#game')).toBeFocused();
    for (const selector of viewport.hidden) await expect(page.locator(selector)).toBeHidden();

    const layout = await measurePeers(page, viewport.visible);
    expect(layout.outsideViewport, `${viewport.width}×${viewport.height} viewport containment`).toEqual([]);
    expect(layout.horizontallyClipped, `${viewport.width}×${viewport.height} horizontal clipping`).toEqual(
      [],
    );
    expect(layout.overlaps, `${viewport.width}×${viewport.height} peer overlap`).toEqual([]);

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const pauseDialog = page.getByRole('dialog', { name: 'Paused' });
    await expect(pauseDialog).toBeVisible();
    await expect(page.locator('#resume-button')).toBeFocused();
    const pauseLayout = await measurePeers(page, ['#pause-dialog .dialog-card']);
    expect(pauseLayout.outsideViewport, `${viewport.width}×${viewport.height} pause containment`).toEqual([]);
    expect(pauseLayout.horizontallyClipped, `${viewport.width}×${viewport.height} pause clipping`).toEqual(
      [],
    );
    await page.getByRole('button', { name: 'Resume flight' }).click();
    await expect(pauseDialog).toBeHidden();
    await expect(page.locator('#game')).toBeFocused();
  }

  expect(errors, errors.join('\n')).toEqual([]);
});

test('keeps training instruments and pause settings usable at representative desktop sizes', async ({
  page,
}) => {
  // The hosted software renderer completed the three viewport sequences in about 61 seconds.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/flight.html');
  await expect(page.locator('html')).toHaveAttribute('data-startup', 'ready', { timeout: 45_000 });
  await expect(page.locator('#flight-status')).toHaveAttribute('data-flight-status', 'flying');

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const peers = ['.identity', '.mission-panel', '.flight-strip', 'nav.actions'];
    if (viewport.width > 1040) peers.push('.controls-hint');
    else await expect(page.locator('.controls-hint')).toBeHidden();
    const viewportLabel = `${viewport.width}×${viewport.height}`;
    expect(await measurePeers(page, peers), `${viewportLabel} training containment`).toEqual({
      outsideViewport: [],
      horizontallyClipped: [],
      overlaps: [],
    });

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const pauseDialog = page.getByRole('dialog', { name: 'Paused' });
    await expect(pauseDialog).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume flight' })).toBeFocused();
    expect(
      await measurePeers(page, ['#pause-overlay > div']),
      `${viewportLabel} training pause containment`,
    ).toEqual({ outsideViewport: [], horizontallyClipped: [], overlaps: [] });
    await page.getByRole('button', { name: 'Resume flight' }).click();
    await expect(pauseDialog).toBeHidden();
    await expect(page.locator('#game')).toBeFocused();
  }

  expect(errors, errors.join('\n')).toEqual([]);
});

async function measurePeers(
  page: Page,
  selectors: readonly string[],
): Promise<{ outsideViewport: string[]; horizontallyClipped: string[]; overlaps: string[] }> {
  return page.evaluate((peerSelectors) => {
    const peers = peerSelectors.map((selector) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) throw new Error(`Missing layout peer ${selector}.`);
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        rect.width === 0 ||
        rect.height === 0
      ) {
        throw new Error(`Expected visible layout peer ${selector}.`);
      }
      return { selector, element, rect };
    });
    const outsideViewport = peers
      .filter(
        ({ rect }) =>
          rect.left < -0.5 ||
          rect.top < -0.5 ||
          rect.right > window.innerWidth + 0.5 ||
          rect.bottom > window.innerHeight + 0.5,
      )
      .map(({ selector }) => selector);
    const horizontallyClipped = peers
      .filter(({ element }) => element.scrollWidth > element.clientWidth + 1)
      .map(({ selector }) => selector);
    const overlaps: string[] = [];
    for (let left = 0; left < peers.length; left += 1) {
      for (let right = left + 1; right < peers.length; right += 1) {
        const a = peers[left]!;
        const b = peers[right]!;
        const overlapWidth = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const overlapHeight = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        if (overlapWidth > 1 && overlapHeight > 1) overlaps.push(`${a.selector} / ${b.selector}`);
      }
    }
    return { outsideViewport, horizontallyClipped, overlaps };
  }, selectors);
}
