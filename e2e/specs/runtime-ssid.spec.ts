import { test, expect } from '@playwright/test';
import { generateIdentityFixture, openApp } from '../fixtures/runtime-config';

const primary = String.raw` 中 <A>,  "\n";&! 😀 `;
const secondary = ' Separate ！ e\u0301 ';
const dialog = '.dialog-container .dialog-buttons button.btn:not(.btn-default)';

test.describe('exact SSID form payloads in offline preview', () => {
  test.beforeEach(async ({ page }) => {
    generateIdentityFixture({ modelId: 'M8', customerId: '0001' });
    await openApp(page);
    await page.locator('input[type="password"]').fill('preview');
    await page.locator('.login-form button').click();
    await expect(page).toHaveURL(/\/web\/dashboard$/);
  });

  test('main form rejects 33 bytes and submits both exact split names', async ({ page }) => {
    await page.goto('/web/setting/wifi');
    const ssids = page.locator('.page-content__main .row-2 .form input[type="text"]');
    await expect(ssids.first()).toHaveValue('Router Preview');
    const save = page.locator('.page-content__bottom .form-button__wrapper button');
    await ssids.first().fill('😀'.repeat(8) + ' ');
    await save.click();
    await expect(page.locator('.form-item-error').first()).toBeVisible();
    await expect(page.locator(dialog)).toBeHidden();

    await page.locator('.smart-connect__switch .mk-switch__inner').first().click();
    await ssids.first().fill(primary);
    await ssids.nth(1).fill(secondary);
    await save.click();
    const posted = page.waitForRequest(request => request.method() === 'POST' &&
      new URL(request.url()).pathname === '/app' &&
      request.postDataJSON()?.method === 'mesh.config.wifi.update');
    await page.locator(dialog).click();
    const { params } = (await posted).postDataJSON();
    expect(params.smart_connect).toBe(false);
    expect(params.bands['2.4G'].ssid).toBe(primary);
    expect(params.bands['5G'].ssid).toBe(secondary);
  });

  test('guest form keeps the typed name through Smart Connect', async ({ page }) => {
    await page.goto('/web/setting/guest');
    await expect(page.locator('[data-e2e="guest-enabled-switch"]')).toBeVisible();
    await page.locator('[data-e2e="guest-enabled-switch"] .mk-switch__inner').click();
    const input = page.locator('[data-e2e="guest-24g-card"] input[type="text"]');
    await input.fill(primary);
    await page.locator('[data-e2e="guest-submit"]').click();
    const posted = page.waitForRequest(request => request.method() === 'POST' &&
      new URL(request.url()).pathname === '/app' &&
      request.postDataJSON()?.method === 'mesh.guestwifi.update');
    await page.locator(dialog).click();
    const { params } = (await posted).postDataJSON();
    expect(params.smart_connect).toBe(true);
    expect(params.bands['2.4G'].ssid).toBe(primary);
    expect(params.bands['5G'].ssid).toBe(primary);
  });
});

test('firstboot shows and submits both exact SSIDs', async ({ page }) => {
  generateIdentityFixture({ modelId: 'M8', customerId: '0001' });
  let submitted = false;
  await page.route('**/app', async route => {
    const request = route.request();
    const method = request.method() === 'POST' && request.postDataJSON()?.method;
    if (method === 'mesh.config.update') submitted = true;
    if (method === 'router.is_initial') {
      await route.fulfill({ json: { result: { status: true } } });
    } else if (submitted && method === 'router.meta.get') {
      await route.fulfill({ status: 503, json: {} });
    } else {
      await route.continue();
    }
  });
  await page.goto('/web/wlan');
  const section = page.locator('.step-item1');
  const names = section.locator('input[type="text"]');
  const credentials = section.locator('input[type="password"]');
  await expect(names.first()).toHaveValue('Router Preview');
  await section.locator('.mk-switch__inner').click();
  await names.first().fill(primary);
  await names.nth(1).fill(secondary);
  await credentials.first().fill('FixturePass24');
  await credentials.nth(1).fill('FixturePass5G');
  const posted = page.waitForRequest(request => request.method() === 'POST' &&
    new URL(request.url()).pathname === '/app' &&
    request.postDataJSON()?.method === 'mesh.config.update');
  await section.locator('.button-container button').click();
  const { params } = (await posted).postDataJSON();
  expect(params.config.wifi.smart_connect).toBe(false);
  expect(params.config.wifi.bands['2.4G'].ssid).toBe(primary);
  expect(params.config.wifi.bands['5G'].ssid).toBe(secondary);
  const summaries = page.locator('.step-item2 .info-container.wifi .info__value[style*="white-space"]');
  await expect(summaries).toHaveCount(2);
  expect(await summaries.allTextContents()).toEqual([primary, secondary]);
  await expect(summaries.first()).toHaveCSS('white-space', 'pre-wrap');
});
