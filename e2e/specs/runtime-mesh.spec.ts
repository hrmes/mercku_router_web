import { test, expect } from '@playwright/test';
import { generateIdentityFixture, openApp } from '../fixtures/runtime-config';

const controller = {
  sn: '080000000000001',
  is_gw: true,
  name: 'Mesh Controller',
  ip: '192.168.128.1',
  status: 'online',
  neighbors: [],
  stations: [],
};
const agent = {
  sn: '080000000000002',
  is_gw: false,
  name: 'Mesh Agent',
  status: 'online',
  neighbors: [{ sn: controller.sn, rssi: 5555, backhaul_type: 'wired' }],
  stations: [],
};

test('pans from empty canvas and opens a controller with optional metadata missing', async ({ page }) => {
  generateIdentityFixture({ modelId: 'M6A', customerId: '0001' });
  await page.route('**/app', route => {
    const request = route.request();
    if (request.method() === 'POST' && request.postDataJSON()?.method === 'mesh.node.get') {
      return route.fulfill({ json: { result: [controller, agent] } });
    }
    return route.continue();
  });
  await openApp(page);
  await page.locator('input[type="password"]').fill('preview');
  await page.locator('.login-form button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);
  await page.goto('/web/dashboard/mesh');

  const canvas = page.locator('#topo');
  await expect(canvas.locator('canvas').first()).toBeVisible();
  const chartState = () => canvas.evaluate(el => {
    const root = el.closest('[data-e2e="dashboard-mesh-page"]') as HTMLElement & {
      __vue__: any;
    };
    const chart = root.__vue__.chart;
    const series = chart.getModel().getSeriesByIndex(0);
    const node = chart.convertToPixel({ seriesIndex: 0 }, series.getData().getItemLayout(0));
    const bounds = el.getBoundingClientRect();
    const blankY = Math.round(chart.getHeight() / 2);
    return {
      nodeX: bounds.left + node[0],
      nodeY: bounds.top + node[1],
      blankX: bounds.left + 12,
      blankY: bounds.top + blankY,
      hit: Boolean(chart.getZr().handler.findHover(12, blankY).target),
    };
  });

  const before = await chartState();
  expect(before.hit).toBe(false);
  await page.mouse.move(before.blankX, before.blankY);
  await page.mouse.down();
  await page.mouse.move(before.blankX + 50, before.blankY + 35, { steps: 5 });
  await page.mouse.up();
  const after = await chartState();
  expect(after.nodeX - before.nodeX).toBeCloseTo(50, 0);
  expect(after.nodeY - before.nodeY).toBeCloseTo(35, 0);

  await page.mouse.click(after.nodeX, after.nodeY);
  const card = page.locator('[data-e2e="dashboard-mesh-detail-card"]');
  await expect(card.locator('[data-e2e="dashboard-mesh-node-name"]')).toHaveText(controller.name);
  await expect(card.locator('.row-3 .value')).toHaveText('-');
  await expect(card.locator('.row-4 .value')).toHaveText(controller.ip);
  await expect(card.locator('.row-5 .value')).toHaveText('-');
});
