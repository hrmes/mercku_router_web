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

test('shows unknown Mesh quality consistently in the graph, detail and legend', async ({ page }) => {
  generateIdentityFixture({ modelId: 'M6A', customerId: '0001' });
  await page.addInitScript(() => localStorage.setItem('lang', 'en-US'));
  await page.route('**/app', route => {
    const request = route.request();
    if (request.method() === 'POST' && request.postDataJSON()?.method === 'mesh.node.get') {
      return route.fulfill({
        json: {
          result: [
            { ...controller, neighbors: [{ sn: agent.sn, backhaul_type: 'wireless_5g' }] },
            { ...agent, neighbors: [{ sn: controller.sn, backhaul_type: 'wireless_5g' }] },
            { ...agent, sn: '080000000000003', name: 'Offline Agent', status: 'offline', neighbors: [] },
          ],
        },
      });
    }
    return route.continue();
  });
  const missingRssiErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes('rssi')) missingRssiErrors.push(message.text());
  });

  await openApp(page);
  await page.locator('input[type="password"]').fill('preview');
  await page.locator('.login-form button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);
  await page.goto('/web/dashboard/mesh');

  const canvas = page.locator('#topo');
  await expect(canvas.locator('canvas').first()).toBeVisible();
  const readGraph = () => canvas.evaluate((el, agentSn) => {
    const vm = (el.closest('[data-e2e="dashboard-mesh-page"]') as HTMLElement & { __vue__: any }).__vue__;
    const series = vm.chart.getOption().series[0];
    const index = series.data.findIndex(node => node.sn === agentSn);
    const node = series.data[index];
    const model = vm.chart.getModel().getSeriesByIndex(0);
    const point = vm.chart.convertToPixel({ seriesIndex: 0 }, model.getData().getItemLayout(index));
    const rect = el.getBoundingClientRect();
    return {
      node,
      offlineNode: series.data.find(item => item.originName === 'Offline Agent'),
      lines: series.links,
      label: vm.labelFormatter({ data: node }),
      labelColor: series.label.rich?.unknown?.color,
      lightText: !vm.isDarkMode,
      x: rect.left + point[0],
      y: rect.top + point[1],
    };
  }, agent.sn);
  const setTheme = (theme: 'light' | 'dark') => canvas.evaluate((el, value) => {
    const vm = (el.closest('[data-e2e="dashboard-mesh-page"]') as HTMLElement & { __vue__: any }).__vue__;
    return vm.$store.commit('setTheme', value);
  }, theme);

  await setTheme('light');
  const light = await readGraph();
  expect(light.lines).toHaveLength(1);
  await page.mouse.click(light.x, light.y);
  const detail = page.locator('[data-e2e="dashboard-mesh-detail-card"]');
  await expect(detail.locator('.connect-quality')).toHaveText('Unknown connection quality');
  await expect(detail.locator('.card-bottom__offline-tips')).toHaveCount(0);

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(theme);
    const graph = await readGraph();
    expect(graph.lightText).toBe(theme === 'light');
    expect(graph.lines).toHaveLength(1);
    expect(graph.lines[0].lineStyle).toEqual({ color: '#858585', type: 'dotted' });
    expect(graph.lines[0]).not.toHaveProperty('rssi');
    expect(graph.node.itemStyle.color).toBe(graph.lines[0].lineStyle.color);
    expect(graph.node.symbol).not.toBe(graph.offlineNode.symbol);
    expect(graph.label).toContain('{unknown|Unknown connection quality}');
    expect(graph.labelColor).toBe(theme === 'light' ? '#606060' : '#c2c2c2');
    await expect(detail.locator('.connect-quality.unknown')).toHaveText('Unknown connection quality');
    await page.locator('.legend-title .ic_connection_quality').click();
    const legend = page.locator('.connect-quality-modal .unknown-quality');
    await expect(legend).toBeVisible();
    await expect(legend).toHaveText('Unknown connection quality');
    await expect(legend.locator('.quality-line')).toHaveCSS('border-top-style', 'dotted');
    await expect(legend.locator('.quality-line')).toHaveCSS('border-top-color', 'rgb(133, 133, 133)');
    await page.locator('.connect-quality-modal .btn-dialog-confirm').click();
  }
  expect(missingRssiErrors).toEqual([]);
});
