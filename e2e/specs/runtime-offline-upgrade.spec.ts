import { expect, test } from '@playwright/test';
import { generateIdentityFixture, openApp } from '../fixtures/runtime-config';
import { byE2E } from '../helpers/selectors';

test('offline upgrade blocks interaction while checking and submitting firmware', async ({ page }) => {
  generateIdentityFixture({ modelId: 'M11R4', customerId: '0001' });
  await openApp(page);
  await page.locator('input[type="password"]').fill('preview');
  await page.locator('.login-form button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);

  const node = { sn: '110000000000001', name: 'Gateway', is_gw: true, version: { current: '1.0.0' } };
  const operationId = '2e6a8a26-7e0d-4bee-bc37-506356424e0f';
  let releaseUpload!: () => void;
  let releaseNodes!: () => void;
  let rejectUpgrade!: () => void;
  let acceptUpgrade!: () => void;
  const uploadReady = new Promise<void>(resolve => { releaseUpload = resolve; });
  const nodesReady = new Promise<void>(resolve => { releaseNodes = resolve; });
  const upgradeFailed = new Promise<void>(resolve => { rejectUpgrade = resolve; });
  const upgradeAccepted = new Promise<void>(resolve => { acceptUpgrade = resolve; });
  let submissions = 0;

  // Playwright can hold the upload response before Chromium emits upload progress.
  await page.addInitScript(() => {
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, async = true, username, password) {
      if (new URL(url, location.href).pathname === '/firmware_upload') {
        window.addEventListener('test:upload-sent', () => {
          this.upload.dispatchEvent(new ProgressEvent('progress', {
            lengthComputable: true, loaded: 100, total: 100,
          }));
        }, { once: true });
      }
      open.call(this, method, url, async, username, password);
    };
  });
  await page.route('**/firmware_upload', async route => {
    await uploadReady;
    await route.fulfill({ json: { result: {
      token: 'firmware-token',
      nodes: [node],
      fw_info: { model: { id: 'M11R4' }, version: '2.0.0' },
    } } });
  });
  await page.route('**/app', async route => {
    const { method } = route.request().postDataJSON();
    if (method === 'mesh.node.get') {
      await nodesReady;
      await route.fulfill({ json: { result: [node] } });
    } else if (method === 'mesh.node.upgrade') {
      submissions += 1;
      if (submissions === 1) {
        await upgradeFailed;
        await route.fulfill({ status: 503, json: { error: { message: 'Upgrade request failed' } } });
      } else {
        await upgradeAccepted;
        await route.fulfill({ status: 202, json: { async: { id: operationId, status: 'pending' } } });
      }
    } else if (method === 'router.operation.query') {
      await route.fulfill({ json: { result: { status: 'pending' } } });
    } else await route.fallback();
  });

  try {
    await page.goto('/web/upgrade/offline');
    const offline = page.locator(byE2E('offline-upgrade-page'));
    const content = offline.locator('.page-content');
    const loading = page.locator(byE2E('global-loading'));
    const upload = page.locator(byE2E('offline-upgrade-upload'));
    const submit = page.locator(byE2E('offline-upgrade-submit'));

    const uploadRequest = page.waitForRequest('**/firmware_upload');
    await upload.locator('input[type="file"]').setInputFiles({
      name: 'firmware.ma', mimeType: 'application/octet-stream', buffer: Buffer.from('firmware'),
    });
    await uploadRequest;
    await expect(loading).toBeHidden();
    await expect(upload.locator('.delete-wrap')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('test:upload-sent')));
    await expect(loading).toBeVisible();
    await expect(upload.locator('.fileinput-button')).toBeDisabled();
    await expect(content).toHaveJSProperty('inert', true);
    const nodeRequest = page.waitForRequest(request => request.url().endsWith('/app')
      && request.postDataJSON()?.method === 'mesh.node.get');
    releaseUpload();
    await nodeRequest;
    await expect(loading).toBeVisible();
    releaseNodes();
    await expect(loading).toBeHidden();
    await expect(content).toHaveJSProperty('inert', false);

    await page.locator(byE2E('offline-upgrade-node')).locator('.message').click();
    const confirm = page.locator('.dialog-buttons button').last();
    await submit.click();
    await confirm.click();
    await expect.poll(() => submissions).toBe(1);
    await expect(loading).toBeVisible();
    await expect(submit).toBeDisabled();
    await expect(content).toHaveJSProperty('inert', true);
    rejectUpgrade();
    await expect(loading).toBeHidden();
    await expect(submit).toBeEnabled();
    await expect(page.locator('.mask-layer')).toHaveCount(0);

    await submit.click();
    await confirm.click();
    await expect(loading).toBeVisible();
    acceptUpgrade();
    await expect(loading).toBeHidden();
    await expect(offline.locator('.mk-upgrade')).toBeVisible();
    expect(submissions).toBe(2);
  } finally {
    releaseUpload();
    releaseNodes();
    rejectUpgrade();
    acceptUpgrade();
  }
});
