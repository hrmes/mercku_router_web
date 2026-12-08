import { test, expect } from '@playwright/test';
import { generateIdentityFixture, openApp } from '../fixtures/runtime-config';

async function login(page: import('@playwright/test').Page) {
  await openApp(page);
  await page.locator('input[type="password"]').fill('preview');
  await page.locator('.login-form button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);
}

async function openWirelessMeshStep(page: import('@playwright/test').Page) {
  await page.goto('/web/mesh/add');
  await page.locator('.wireless__wrap .card').click();
  await page.locator('.wireless-mesh-tips-modal button').click();
  const next = page.locator('.step-item:visible .button-container button').last();
  await next.click();
  await next.click();
  return next;
}

test.describe('runtime capability pages', () => {
  const cases = [
    {
      modelId: 'M11R2',
      menu: 'setting',
      route: 'sfp',
      pageSelector: '.radio-card-group-container',
    },
    {
      modelId: 'M13R0',
      menu: 'setting',
      route: 'fan',
      pageSelector: '.radio-card-group-container',
    },
    {
      modelId: 'M16R0',
      menu: 'setting',
      route: 'powersupply',
      pageSelector: '.radio-group-container',
    },
    {
      modelId: 'M6R0',
      menu: 'advance',
      route: 'frozen-config',
      pageSelector: '.page.frozen',
    },
  ];

  cases.forEach(({ modelId, menu, route, pageSelector }) => {
    test(`${modelId} opens its existing ${route} page`, async ({ page }) => {
      generateIdentityFixture({ modelId, customerId: '0001' });
      const pageErrors: string[] = [];
      page.on('pageerror', error => pageErrors.push(error.message));

      await login(page);
      await page.locator(`[data-e2e="nav-${menu}"]`).click();
      await expect(page.locator(`[data-e2e="aside-${route}"]`)).toBeVisible();
      await page.locator(`[data-e2e="aside-${route}"]`).click();

      await expect(page).toHaveURL(new RegExp(`/web/(?:setting|advance)/${route}$`));
      await expect(page.locator(pageSelector)).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  });

  test('Mesh Add opens the existing M6s flow', async ({ page }) => {
    generateIdentityFixture({ modelId: 'M11R4', customerId: '0001' });
    await login(page);
    await page.goto('/web/mesh/add');
    await expect(page.locator('.choose__add__type')).toBeVisible();
  });

  for (const pendingAdd of [false, true]) {
    test(`wireless Mesh locks the wizard and waits for the node (pending add: ${pendingAdd})`, async ({ page }) => {
      generateIdentityFixture({ modelId: 'M11R4', customerId: '0001' });
      await login(page);

      const addId = '2e6a8a26-7e0d-4bee-bc37-506356424e0f';
      const readId = '2e6a8a26-7e0d-4bee-bc37-506356424e10';
      let releaseAdd!: () => void;
      let releaseQuery!: () => void;
      let releaseRead!: () => void;
      const addGate = new Promise<void>(resolve => { releaseAdd = resolve; });
      const queryGate = new Promise<void>(resolve => { releaseQuery = resolve; });
      const readGate = new Promise<void>(resolve => { releaseRead = resolve; });
      const queries: string[] = [];
      let adds = 0;
      let reads = 0;
      await page.route('**/app', async route => {
        const { method, params } = route.request().postDataJSON();
        if (method === 'mesh.node.add') {
          adds += 1;
          await addGate;
          await route.fulfill({
            status: pendingAdd ? 202 : 200,
            json: pendingAdd
              ? { result: { status: 'unknown', operation_id: addId } }
              : { result: { triggered: true, paired: false, operation_id: addId },
                async: { id: addId, status: 'settled' } },
          });
        } else if (method === 'router.operation.query') {
          queries.push(params.id);
          if (pendingAdd) await queryGate;
          await route.fulfill({ json: { result: { status: 'settled', outcome: 'completed' } } });
        } else if (method === 'mesh.node.new.info') {
          const currentRead = ++reads;
          await readGate;
          await route.fulfill(currentRead === 1 && pendingAdd ? {
            status: 503,
            json: { error: { code: 'unavailable' } },
          } : {
            json: {
              result: { sn: currentRead === 1 ? '' : '110000000000002' },
              async: { id: readId, status: 'settled' },
            },
          });
        } else await route.fallback();
      });

      try {
        await page.clock.install();
        const next = await openWirelessMeshStep(page);
        const step = page.locator('.step-item:visible');
        await next.click();
        const loading = page.locator('[data-e2e="global-loading"]');
        await expect.poll(() => adds).toBe(1);
        await expect(loading).toBeVisible({ timeout: 1200 });
        await expect(next).toBeDisabled();
        await expect(step.locator('.btn-default')).toBeDisabled();
        releaseAdd();
        if (pendingAdd) {
          await expect.poll(() => queries).toEqual([addId]);
          await expect(loading).toBeVisible();
          await expect(next).toBeDisabled();
          expect(reads).toBe(0);
          releaseQuery();
        }

        await expect.poll(() => reads).toBe(1);
        await page.clock.runFor(3100);
        expect(reads).toBe(1);
        await expect(loading).toBeVisible();
        await expect(page.locator('.result-container')).toBeHidden();
        releaseRead();
        await expect(page.locator('.node-sn')).toContainText('110000000000002');
        await expect(loading).toBeHidden();
        expect(adds).toBe(1);
        expect(reads).toBe(2);
        expect(queries).toEqual(pendingAdd ? [addId] : []);
      } finally {
        releaseAdd();
        releaseQuery();
        releaseRead();
      }
    });
  }

  for (const outcome of ['completed', 'failed']) {
    test(`wireless Mesh recovers a timed-out operation check (${outcome})`, async ({ page }) => {
      generateIdentityFixture({ modelId: 'M11R4', customerId: '0001' });
      await login(page);
      await page.clock.install();

      const addId = '2e6a8a26-7e0d-4bee-bc37-506356424e0f';
      const queries: string[] = [];
      let receipt: { status: string; outcome?: string } = { status: 'active' };
      let adds = 0;
      let reads = 0;
      await page.route('**/app', async route => {
        const { method, params } = route.request().postDataJSON();
        if (method === 'mesh.node.add') {
          adds += 1;
          await route.fulfill({
            status: 202,
            json: { result: { status: 'unknown', operation_id: addId } },
          });
        } else if (method === 'router.operation.query') {
          queries.push(params.id);
          await route.fulfill({ json: { result: receipt } });
        } else if (method === 'mesh.node.new.info') {
          reads += 1;
          await route.fulfill({ json: { result: { sn: '110000000000002' } } });
        } else await route.fallback();
      });

      const next = await openWirelessMeshStep(page);
      await next.click();
      await expect.poll(() => queries.length).toBeGreaterThan(0);
      await page.clock.fastForward(121000);
      const loading = page.locator('[data-e2e="global-loading"]');
      const failure = page.locator('.result-container__fail');
      const check = page.locator('[data-e2e="mesh-add-check-status"]');
      await expect(loading).toBeHidden();
      await expect(failure).toBeHidden();
      await expect(check).toBeVisible();

      receipt = { status: 'unknown' };
      const initialQueries = queries.length;
      await check.click();
      await expect.poll(() => queries.length).toBe(initialQueries + 1);
      await expect(check).toBeEnabled();
      await expect(failure).toBeHidden();
      expect(reads).toBe(0);

      receipt = { status: 'settled', outcome };
      await check.click();
      if (outcome === 'completed') {
        await expect(page.locator('.node-sn')).toContainText('110000000000002');
        expect(reads).toBe(1);
      } else {
        await expect(failure).toBeVisible();
        expect(reads).toBe(0);
      }
      await expect(check).toBeHidden();
      await expect(loading).toBeHidden();
      expect(adds).toBe(1);
      expect(queries.every(id => id === addId)).toBe(true);
    });
  }
});
