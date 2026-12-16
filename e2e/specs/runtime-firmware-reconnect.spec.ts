import { expect, test, type Page, type Route } from '@playwright/test';
import { generateIdentityFixture } from '../fixtures/runtime-config';
import { byE2E } from '../helpers/selectors';

const id = 'e02b3422-715d-4d45-ae5a-1bbaf8baf6bd';
const self = { sn: '110000000000001', name: 'Managed router', is_gw: false, version: { current: '3.8.0', latest: '4.0.0' } };
const peer = { ...self, sn: '110000000000002', is_gw: true, name: 'Mesh node' };
const result = (route: Route, receipt: object) => route.fulfill({ json: { result: receipt } });
const runningVersion = '3.8.0-rc.1';
const withVersion = (node: typeof self, current: string) => ({
  ...node, status: 'online', version: { ...node.version, current },
});

async function setup(page: Page, opts: {
  offline?: boolean; child?: boolean; pending?: boolean; validate?: boolean; lostSubmit?: boolean;
} = {}) {
  generateIdentityFixture({ modelId: 'M11R4', customerId: '0001' });
  await page.addInitScript(() => {
    localStorage.setItem('lang', 'en-US');
    localStorage.setItem('role', 'admin');
    localStorage.setItem('mode', 'router');
  });
  const target = opts.child ? peer : self;
  let submits = 0;
  let signedIn = true;
  let entryOnline = true;
  let apiOnline = true;
  let entryProbes = 0;
  let nextHash = false;
  let sessionChecks = 0;
  let background: number | 'refused' | undefined;
  let operation = (route: Route) => result(route, { status: 'active' });
  let readVersion: ((route: Route) => Promise<void>) | undefined;
  const versionReads: string[] = [];
  const observations: { id: string; until?: string }[] = [];
  const documents: string[] = [];
  page.on('request', request => {
    if (request.isNavigationRequest()) documents.push(request.url());
  });
  const entry = async (route: Route) => {
    if (!entryOnline) return route.abort('connectionrefused');
    if (!nextHash) return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/(name="x-web-version-hash" content=")[^"]+/, '$1host-new-web-hash')
      .replace('</head>', '<link rel="stylesheet" href="/post-upgrade.new-build.css"></head>')
      .replace('</body>', '<script src="/post-upgrade.new-build.js"></script></body>');
    return route.fulfill({ response, body: html });
  };
  await page.route('**/index.html?t=*', route => {
    entryProbes += 1;
    return entry(route);
  });
  await page.route('**/web/dashboard?web-reconnect=*', entry);
  await page.route('**/post-upgrade.new-build.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'window.newFirmwareWebAsset = true;',
  }));
  await page.route('**/post-upgrade.new-build.css', route => route.fulfill({
    contentType: 'text/css', body: ':root { --firmware-web-build: new; }',
  }));
  await page.route('**/firmware_upload', route => result(route, {
    token: 'fixture-token', nodes: [target], fw_info: { model: { id: 'M11R4' }, version: '4.0.0' },
  }));
  await page.route('**/app', async route => {
    const { method, params } = route.request().postDataJSON();
    if (readVersion && (method === 'router.meta.get' || method === 'mesh.node.get')) {
      versionReads.push(method);
      return readVersion(route);
    }
    if (method === 'router.meta.get') {
      return apiOnline ? result(route, self) : route.abort('connectionrefused');
    }
    if (method === 'mesh.node.get') return result(route, [self, peer]);
    if (method === 'mesh.node.upgradability.get') return result(route, [target]);
    if (method === 'router.is_login') {
      sessionChecks += 1;
      return result(route, { status: signedIn, role: signedIn ? 'admin' : '' });
    }
    if (method === 'mesh.node.upgrade') {
      submits += 1;
      expect(params.node_ids).toEqual([target.sn]);
      if (opts.lostSubmit) return route.abort('connectionreset');
      if (opts.validate) {
        return route.fulfill({ status: 422, json: {
          async: { id, status: 'settled' },
          error: { code: 'invalid-firmware', message: 'Firmware validation failed', reason: 'apply-failed' },
        } });
      }
      return route.fulfill({
        status: opts.pending ? 202 : 200,
        json: {
          async: { id, status: 'active' },
          result: opts.pending ? { pending: true } : { message: 'Upgrade requested' },
        },
      });
    }
    if (method === 'router.operation.query') {
      observations.push(params);
      return operation(route);
    }
    if (method === 'mesh.wan.status.get' && background) {
      if (background === 'refused') return route.abort('connectionrefused');
      return route.fulfill({ status: background });
    }
    return route.fallback();
  });

  await page.clock.install();
  await page.goto('/web/upgrade/' + (opts.offline ? 'offline' : 'online'));
  if (opts.offline) {
    const upload = page.locator(byE2E('offline-upgrade-upload'));
    await upload.locator('input[type="file"]').setInputFiles({
      name: 'firmware.ma', mimeType: 'application/octet-stream', buffer: Buffer.from('firmware'),
    });
  }
  const type = opts.offline ? 'offline' : 'online';
  await page.locator(byE2E(type + '-upgrade-node')).locator('.message').click();
  await page.locator(byE2E(type + '-upgrade-submit')).click();

  return {
    observations,
    documents,
    progress: page.locator('.mk-upgrade'),
    version: page.locator('.mk-upgrade-node__version'),
    versionReads,
    readVersion: (handler: (route: Route) => Promise<void>) => { readVersion = handler; },
    submits: () => submits,
    sessionChecks: () => sessionChecks,
    entryProbes: () => entryProbes,
    setSession: (valid: boolean) => { signedIn = valid; },
    changeWebBuild: () => { nextHash = true; },
    setEntryOnline: (online: boolean) => { entryOnline = online; },
    setApiOnline: (online: boolean) => { apiOnline = online; },
    query: (handler: (route: Route) => Promise<void>) => { operation = handler; },
    confirm: () => page.locator('.dialog-buttons button').last().click(),
    backgroundRequest: async (response: typeof background) => {
      background = response;
      await page.evaluate(async () => {
        const shell = document.querySelector('.scrollbar-wrap') as HTMLElement & { __vue__: any };
        await shell.__vue__.$http.getWanStatus().catch(() => {});
      }).catch(() => {}); // A normal 401 can unload the document before evaluate returns.
      background = undefined;
    },
    async tick(count: number) {
      await expect.poll(async () => {
        if (observations.length < count) await page.clock.fastForward(5000);
        return observations.length;
      }).toBe(count);
    },
  };
}

test('offline 200 handoff survives network and Session errors, then loads a different web build', async ({ page }) => {
  const flow = await setup(page, { offline: true });
  const oldHash = await page.locator('meta[name="x-web-version-hash"]').getAttribute('content');
  flow.setEntryOnline(false);
  flow.query(route => route.abort('connectionrefused'));
  await flow.confirm();
  await expect(flow.progress.locator('.mk-upgrade-result__status')).toContainText(/install|upgrad/i);
  await expect(flow.version).toContainText('3.8.0');
  await expect.poll(() => flow.observations.length).toBe(1);
  await flow.backgroundRequest(401);
  await flow.backgroundRequest('refused');
  await flow.backgroundRequest(503);
  flow.query(route => route.abort('timedout'));
  await flow.tick(2);
  flow.query(route => route.fulfill({ status: 502 }));
  await flow.tick(3);
  flow.query(route => route.fulfill({ status: 401 }));
  await flow.tick(4);
  flow.setEntryOnline(true);
  flow.query(route => result(route, { status: 'unknown', reason: 'unavailable' }));
  await flow.tick(5);
  await expect(page).toHaveURL(/\/upgrade\/offline$/);
  await expect(flow.progress.getByRole('button')).toHaveCount(0);
  flow.changeWebBuild();
  flow.setSession(false);
  flow.readVersion(route => route.request().postDataJSON().method === 'router.meta.get'
    ? result(route, withVersion(self, runningVersion))
    : route.fulfill({ status: 401, json: { error: { message: 'Not logged in' } } }));
  flow.query(route => result(route, { status: 'settled', outcome: 'completed' }));
  await flow.tick(6);
  await expect(flow.progress.locator('.mk-upgrade-result__status')).toContainText(/success/i);
  await expect(flow.version.locator('span')).toHaveText(runningVersion);
  expect(flow.versionReads).toEqual(['router.meta.get']);
  await flow.backgroundRequest(401);
  await flow.backgroundRequest('refused');
  await expect(page).toHaveURL(/\/web\/upgrade\/offline$/);
  await expect(flow.progress.getByRole('status')).toContainText(/success/i);
  await flow.progress.getByRole('button').click();
  await expect(page).toHaveURL(/\/web\/login$/);
  await expect.poll(() => page.evaluate(() => (window as any).newFirmwareWebAsset)).toBe(true);
  await expect.poll(() => page.evaluate(() => (
    getComputedStyle(document.documentElement).getPropertyValue('--firmware-web-build').trim()
  ))).toBe('new');
  await expect(page.locator('meta[name="x-web-version-hash"]')).not.toHaveAttribute('content', oldHash!);
  expect(flow.sessionChecks()).toBe(1);
  expect(flow.submits()).toBe(1);
  expect(flow.observations.every(params => params.id === id && !params.until)).toBe(true);
  expect(flow.documents.filter(url => url.includes('web-reconnect='))).toHaveLength(1);
});

for (const outcome of ['completed', 'failed', 'outcome-unknown'] as const) {
  test('202 waits for confirmed handoff and reports ' + outcome + ' before same-hash reload', async ({ page }) => {
    const flow = await setup(page, { offline: true, pending: true });
    const hash = await page.locator('meta[name="x-web-version-hash"]').getAttribute('content');
    await flow.confirm();
    await expect(flow.progress.getByRole('status')).toContainText('Preparing');
    await expect.poll(() => flow.observations.length).toBe(1);
    expect(flow.observations[0]).toEqual({ id, until: 'handoffRequested' });
    flow.query(route => result(route, { status: 'active', handoffRequested: true }));
    await flow.tick(2);
    await expect(flow.progress.getByRole('status')).not.toContainText('Preparing');
    flow.readVersion(route => result(route, withVersion(self, runningVersion)));
    flow.query(route => result(route, {
      status: 'settled',
      outcome: outcome === 'completed' ? outcome : 'failed',
      ...(outcome === 'outcome-unknown' ? { reason: outcome } : {}),
    }));
    await flow.tick(3);
    const copy = { completed: /success/i, failed: /fail/i, 'outcome-unknown': /could not be confirmed/i };
    await expect(flow.progress.getByRole('status')).toContainText(copy[outcome]);
    await expect(flow.version.locator('span')).toHaveText(outcome === 'completed' ? runningVersion : '3.8.0');
    expect(flow.versionReads).toEqual(outcome === 'completed' ? ['router.meta.get'] : []);
    await flow.progress.getByRole('button').click();
    await expect(page).toHaveURL(/\/web\/dashboard$/);
    await expect(page.locator('meta[name="x-web-version-hash"]')).toHaveAttribute('content', hash!);
    expect(flow.sessionChecks()).toBe(1);
    expect(flow.submits()).toBe(1);
    expect(flow.observations[2]).toEqual({ id });
    expect(flow.documents).toHaveLength(2);
  });
}

for (const reachable of [true, false]) {
  test('one upgrade deadline when the original receipt stays unknown, reachable=' + reachable, async ({ page }) => {
    const flow = await setup(page, { offline: true });
    flow.setEntryOnline(reachable);
    flow.query(route => reachable
      ? result(route, { status: 'unknown', reason: 'outcome-unknown' })
      : route.abort('connectionreset'));
    await flow.confirm();
    await expect.poll(() => flow.observations.length).toBe(1);
    await flow.tick(2);
    await expect(page).toHaveURL(/\/upgrade\/offline$/);
    // Place a fresh, real request immediately before the shared deadline.
    await page.clock.fastForward(892000);
    await expect.poll(() => flow.entryProbes()).toBe(3);
    await page.clock.fastForward(4200);
    if (reachable) {
      await expect(page).toHaveURL(/\/upgrade\/offline$/);
      await expect(flow.progress.getByRole('status')).toContainText('could not be confirmed');
      await flow.progress.getByRole('button').click();
    } else {
      await expect(page).toHaveURL(/\/unconnect\?upgrade=1$/);
      await expect(page.locator('.unconnect')).toContainText('wired network');
      flow.setEntryOnline(true);
      await page.locator('.unconnect button').click();
    }
    await expect(page).toHaveURL(/\/web\/dashboard$/);
    expect(flow.documents).toHaveLength(2);
    expect(flow.submits()).toBe(1);
  });
}

test('explicit validation rejection leaves the current document and ends observation', async ({ page }) => {
  const flow = await setup(page, { offline: true, validate: true });
  await flow.confirm();
  await expect(page.getByText('Upgrade failed', { exact: true })).toBeVisible();
  await expect(page.getByText('Firmware validation failed')).toBeHidden();
  await expect(flow.progress).toBeHidden();
  expect(flow.observations).toEqual([]);
  expect(flow.submits()).toBe(1);
  await flow.backgroundRequest(401);
  await expect(page).toHaveURL(/\/web\/login$/);
});

test('online peer-only upgrade preserves downloading and the management document', async ({ page }) => {
  const flow = await setup(page, { child: true });
  await flow.confirm();
  await expect(flow.progress.getByRole('status')).toContainText(/download/i);
  await expect(flow.version.locator('span')).toHaveText('3.8.0');
  await expect.poll(() => flow.observations.length).toBe(1);
  expect(flow.observations[0]).toEqual({ id });
  flow.readVersion(route => result(route, [
    withVersion(self, '5.0.0'), withVersion(peer, runningVersion),
  ]));
  flow.query(route => result(route, { status: 'settled', outcome: 'completed' }));
  await flow.tick(2);
  await expect(flow.progress.getByRole('status')).toContainText(/success/i);
  await expect(flow.version.locator('span')).toHaveText(runningVersion);
  expect(flow.versionReads).toEqual(['mesh.node.get']);
  await flow.progress.locator('.mk-upgrade-header__close').click();
  await expect(flow.progress).toBeHidden();
  await expect(page).toHaveURL(/\/web\/upgrade\/online$/);
  expect(flow.documents).toHaveLength(1);
  expect(flow.sessionChecks()).toBe(0);
});

for (const unavailable of ['session expired', 'node missing', 'cached version']) {
  test('online peer success hides the version when ' + unavailable, async ({ page }) => {
    const flow = await setup(page, { child: true });
    flow.readVersion(route => {
      if (unavailable === 'session expired') {
        return route.fulfill({ status: 401, json: { error: { message: 'Not logged in' } } });
      }
      const nodes = [withVersion(self, '5.0.0')];
      if (unavailable === 'cached version') nodes.push(withVersion(peer, '3.8.0'));
      return result(route, nodes);
    });
    flow.query(route => result(route, { status: 'settled', outcome: 'completed' }));
    const versionReply = page.waitForResponse(response => response.url().endsWith('/app') &&
      response.request().postDataJSON()?.method === 'mesh.node.get');
    await flow.confirm();
    await expect(flow.progress.getByRole('status')).toContainText(/success/i);
    const response = await versionReply;
    expect(response.status()).toBe(unavailable === 'session expired' ? 401 : 200);
    await response.finished();
    expect(flow.versionReads).toEqual(['mesh.node.get']);
    await expect(flow.version).toBeHidden();
    await expect(flow.progress.getByRole('alert')).toHaveCount(0);
    await expect(page).toHaveURL(/\/web\/upgrade\/online$/);
    await flow.progress.locator('.mk-upgrade-header__close').click();
    await expect(flow.progress).toBeHidden();
    expect(flow.documents).toHaveLength(1);
  });
}

test('local success can reload while its version request is pending', async ({ page }) => {
  const flow = await setup(page, { pending: true });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  flow.readVersion(async route => {
    await held;
    await result(route, withVersion(self, runningVersion));
  });
  flow.query(route => result(route, { status: 'settled', outcome: 'completed' }));
  await flow.confirm();
  try {
    await expect.poll(() => flow.versionReads).toEqual(['router.meta.get']);
    await expect(flow.progress.getByRole('status')).toContainText(/success/i);
    await expect(flow.version).toBeHidden();
    const reload = flow.progress.getByRole('button');
    await expect(reload).toBeEnabled();
    // Complete the page navigation before the version response is released.
    await reload.click();
    await expect(page).toHaveURL(/\/web\/dashboard$/);
  } finally {
    release();
  }
});

test('leaving and re-entering the upgrade page cancels the old query and restores ordinary disconnect handling', async ({ page }) => {
  const flow = await setup(page);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  flow.query(async route => {
    await held;
    await result(route, { status: 'settled', outcome: 'completed' });
  });
  await flow.confirm();
  await expect.poll(() => flow.observations.length).toBe(1);
  const move = (path: string) => page.evaluate(dest => {
    const shell = document.querySelector('.scrollbar-wrap') as HTMLElement & { __vue__: any };
    return shell.__vue__.$router.push(dest);
  }, path);
  try {
    await move('/dashboard');
    await move('/upgrade/online');
  } finally {
    release();
  }
  await page.clock.fastForward(15000);
  await expect(page).toHaveURL(/\/web\/upgrade\/online$/);
  await expect(flow.progress).toBeHidden();
  expect(flow.observations).toHaveLength(1);
  expect(flow.submits()).toBe(1);
  if (process.env.VUE_APP_OFFLINE_PREVIEW === '0') {
    await flow.backgroundRequest('refused');
    await expect(page).toHaveURL(/\/web\/unconnect$/);
  }
});

test('online local pending survives an Axios timeout and continues with the same ID', async ({ page }) => {
  const flow = await setup(page, { pending: true });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  flow.query(async route => {
    await held;
    await result(route, { status: 'active' });
  });
  const timeout = page.waitForEvent('requestfailed', request => (
    request.url().endsWith('/app') && request.postDataJSON()?.method === 'router.operation.query'
  ));
  await flow.confirm();
  try {
    await expect(flow.progress.getByRole('status')).toContainText(/download/i);
    await timeout; // Hold the actual XHR beyond its deadline.
    await expect(page).toHaveURL(/\/web\/upgrade\/online$/);
    flow.query(route => result(route, { status: 'active', handoffRequested: true }));
    await flow.tick(2);
    await expect(flow.progress.getByRole('status')).toContainText(/upgrad/i);
    expect(flow.observations).toEqual([{ id, until: 'handoffRequested' }, { id, until: 'handoffRequested' }]);
    expect(flow.submits()).toBe(1);
  } finally {
    release();
  }
});

test('older Suite rejects until and still settles the same original ID', async ({ page }) => {
  const flow = await setup(page, { pending: true });
  flow.query(route => route.request().postDataJSON().params.until
    ? route.fulfill({ status: 400, json: { error: { reason: 'invalid-input' } } })
    : result(route, { status: 'settled', outcome: 'completed' }));
  await flow.confirm();
  await expect(flow.progress.getByRole('status')).toContainText(/success/i);
  expect(flow.observations).toEqual([{ id, until: 'handoffRequested' }, { id }]);
  await flow.progress.getByRole('button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);
  expect(flow.submits()).toBe(1);
});

test('a lost submit reply waits through initially reachable HTML, then shows unknown after loss and recovery', async ({ page }) => {
  const flow = await setup(page, { offline: true, lostSubmit: true });
  await flow.confirm();
  await expect(flow.progress.getByRole('status')).toContainText('Preparing');
  await page.clock.fastForward(6000);
  await expect.poll(flow.entryProbes).toBe(1);
  await page.clock.fastForward(5000);
  await expect.poll(flow.entryProbes).toBe(2);
  await expect(flow.progress.getByRole('status')).toContainText('Preparing');

  flow.setApiOnline(false);
  flow.setEntryOnline(false);
  const metaFailure = page.waitForEvent('requestfailed', request =>
    request.url().endsWith('/app') && request.postDataJSON()?.method === 'router.meta.get');
  await page.clock.fastForward(5000);
  await metaFailure;
  await expect(flow.progress.getByRole('status')).toContainText('Preparing');
  flow.setEntryOnline(true);
  await page.clock.fastForward(5000);
  await expect(flow.progress.getByRole('status')).toContainText('could not be confirmed');
  expect(flow.observations).toEqual([]);
  expect(flow.submits()).toBe(1);
  await flow.progress.getByRole('button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);
});

test('an unfinished final query cannot carry forward an old reachable result', async ({ page }) => {
  const flow = await setup(page, { offline: true });
  await flow.confirm();
  await expect.poll(() => flow.observations.length).toBe(1);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  flow.query(async route => {
    await held;
    await route.abort('connectionrefused');
  });
  try {
    await page.clock.fastForward(896000);
    await expect.poll(() => flow.observations.length).toBe(2);
    await page.clock.fastForward(10000);
    await expect(page).toHaveURL(/\/unconnect\?upgrade=1$/);
    await expect(page.locator('.unconnect')).toContainText('could not be confirmed');
  } finally {
    release();
  }
});

test('a lost submit reply with continuous HTML access waits until the original deadline', async ({ page }) => {
  const flow = await setup(page, { offline: true, lostSubmit: true });
  await flow.confirm();
  await expect(flow.progress.getByRole('status')).toContainText('Preparing');
  await page.clock.fastForward(6000);
  await expect.poll(flow.entryProbes).toBe(1);
  await expect(flow.progress.getByRole('status')).toContainText('Preparing');
  const entry = page.waitForResponse(response => response.url().includes('/index.html?t='));
  await page.clock.fastForward(890000);
  await entry;
  await expect(flow.progress.getByRole('status')).toContainText('Preparing');
  await page.clock.fastForward(4500);
  await expect(flow.progress.getByRole('status')).toContainText('could not be confirmed');
  expect(flow.observations).toEqual([]);
  expect(flow.submits()).toBe(1);
});

test('fresh API evidence keeps the result visible when HTML is not ready at the deadline', async ({ page }) => {
  const flow = await setup(page, { offline: true });
  flow.setEntryOnline(false);
  flow.query(route => result(route, { status: 'settled', outcome: 'completed' }));
  await flow.confirm();
  await expect.poll(flow.entryProbes).toBe(1);
  await page.clock.fastForward(896000);
  await expect.poll(flow.entryProbes).toBe(2);
  await page.clock.fastForward(4500);
  await expect(page).toHaveURL(/\/web\/upgrade\/offline$/);
  await expect(flow.progress.getByRole('status')).toContainText(/success/i);
  await flow.progress.getByRole('button').click();
  await expect(flow.progress.getByRole('alert')).toContainText('web page could not be loaded');
  await flow.backgroundRequest(401);
  await flow.backgroundRequest('refused');
  await expect(page).toHaveURL(/\/web\/upgrade\/offline$/);
  expect(flow.documents).toHaveLength(1);
  flow.setEntryOnline(true);
  await flow.progress.getByRole('button').click();
  await expect(page).toHaveURL(/\/web\/dashboard$/);
  expect(flow.documents).toHaveLength(2);
});

for (const status of ['not-accepted', 'rejected']) {
  test(status + ' is shown as failure and leaving the result restores ordinary HTTP navigation', async ({ page }) => {
    const flow = await setup(page, { offline: true, pending: true });
    flow.query(route => result(route, { status, reason: 'busy' }));
    await flow.confirm();
    await expect(flow.progress.getByRole('status')).toContainText(/fail/i);
    await flow.backgroundRequest(401);
    await expect(page).toHaveURL(/\/web\/upgrade\/offline$/);
    if (status === 'not-accepted') await flow.progress.locator('.mk-upgrade-header__close').click();
    else {
      await page.evaluate(() => {
        const shell = document.querySelector('.scrollbar-wrap') as HTMLElement & { __vue__: any };
        return shell.__vue__.$router.push('/dashboard');
      });
      await expect(page).toHaveURL(/\/web\/dashboard$/);
    }
    await expect(flow.progress).toBeHidden();
    await flow.backgroundRequest(401);
    await expect(page).toHaveURL(/\/web\/login$/);
    expect(flow.submits()).toBe(1);
  });
}
