import { expect, test } from '@playwright/test';

test('serves the checked production game under its CSP with immutable JavaScript and WASM assets', async ({
  page,
}) => {
  test.skip(!process.env.VOXEL_STRIKE_TEST_URL, 'Requires the production static server.');
  test.setTimeout(60_000);
  const errors: string[] = [];
  const wasmResponses: { contentType: string; cache: string }[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith('.wasm')) {
      const headers = response.headers();
      wasmResponses.push({
        contentType: headers['content-type'] ?? '',
        cache: headers['cache-control'] ?? '',
      });
    }
  });

  const response = await page.goto('/?seed=42');
  expect(response?.ok()).toBe(true);
  const headers = response?.headers() ?? {};
  expect(headers['cache-control']).toBe('no-cache');
  expect(headers['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
  expect(headers['content-security-policy']).not.toContain("'unsafe-eval'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
  expect(wasmResponses.length).toBeGreaterThan(0);
  for (const wasm of wasmResponses) {
    expect(wasm.contentType).toContain('application/wasm');
    expect(wasm.cache).toContain('immutable');
  }

  const scripts = await page
    .locator('script[type="module"][src]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('src')!));
  expect(scripts.length).toBeGreaterThan(0);
  for (const script of scripts) {
    const asset = await page.request.get(script);
    expect(asset.ok()).toBe(true);
    expect(asset.headers()['cache-control']).toContain('immutable');
  }
  for (const entry of ['/flight.html', '/benchmark.html']) {
    const result = await page.request.get(entry);
    expect(result.ok()).toBe(true);
    expect(result.headers()['cache-control']).toBe('no-cache');
  }
  expect((await page.request.get('/does-not-exist')).status()).toBe(404);
  expect((await page.request.get('/third-party/README.txt')).ok()).toBe(true);
  expect(errors, errors.join('\n')).toEqual([]);
});
