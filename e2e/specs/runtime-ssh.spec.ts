import { expect, test, type Page } from '@playwright/test';
import { generateIdentityFixture } from '../fixtures/runtime-config';

const id = 'e02b3422-715d-4d45-ae5a-1bbaf8baf6bd';
const key = {
  name: 'Support', type: 'ssh-rsa', managed: true, expires_at: 150,
  fingerprint: 'SHA256:U1P1KmDuLIguPWOD59ul2jVIDAkoo8D1LWdnv8bRt/s',
};
const pub = 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAAgQDQBqwoW5xLsBUfPxkTatZc4J6Q6raQOJdh7/vwCaEiRpl/LqWZavnsw+WLffpSS461aPYGm6tzu4AKClYv0LSmkAexFcfAU8AOS1XewxMdjKinHma5zUURL+WmOKURMR5Vg+CpZKeWdv04/wIsdh0ravSYU7Ig779SXF/aG7tVjQ==';
const p256 = 'ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBLt7+fUdjN+9voht+3MHLzTrMOUTz3GJUJljjQv1idhwfmW/bgCu+tLPsLOZvc4DP566KucETVEb2sqkTUSOlAg=';
const p256Second = "ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBPkI1tRWvqx1cMAZjs+Bo2Tjvtjf3sAdWMaSUFRhkiidFNYGhSEc+3dL9F4h+0MWR2btelk54MqVv4QJjPTxGxQ=";
const p256Third = "ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBDWuTqDx7m4gmrdG4thk06zYuYL/2Qp8n8gY912QX42rHDcXREVuuslWdGe7UcoN0EDg/71CZbGvqEd4XY1nMrQ=";
const fingerprintSecond = "SHA256:H34f/BZfdrw3u92FjKM0pldpsHv5fDpMii6Fr5dPQeo";
const fingerprintThird = "SHA256:EbzqSEzWPNVgjltj9zJvgEUql9t0KxMLc+0WlrxX7XY";
const exampleName = ';;;积极jojo bobo ufufuf;;;;p;$$';
const path = '/web/advance/ssh';

async function setup(page: Page, role = 'super', kind = 'account', initial = false, login = false, language = 'en-US') {
  generateIdentityFixture({ modelId: 'M11R4', customerId: '0001' });
  await page.addInitScript(lang => {
    localStorage.setItem('lang', lang);
    localStorage.setItem('role', 'super');
    localStorage.setItem('mode', 'router');
  }, language);
  const calls: string[] = [];
  const trace: string[] = [];
  const observations: string[] = [];
  const items: object[] = [
    { ...key, name: undefined, fingerprint: 'external', managed: false },
    { type: 'ssh-rsa', fingerprint: 'unknown' },
    key,
  ];
  const state = { enabled: true, unknown: false, missing: false, stale: false, incomplete: false, denied: false, failure: "", failedReads: 0, delayed: "" };
  const writes: any[] = [];
  await page.route('**/app', async route => {
    const { method, params } = route.request().postDataJSON();
    trace.push(method);
    const delay = (
      (state.delayed === 'ddns' && method === 'mesh.ddns.get') ||
      (state.delayed === 'wwa' && method === 'router.wwa.get') ||
      (state.delayed === 'ssh' && ['router.is_initial', 'router.ssh.get'].includes(method))
    );
    if (delay) await new Promise(resolve => setTimeout(resolve, 3000));
    const reply = (result: object) => route.fulfill({ json: { result } });
    if (method === 'router.is_login') return reply({
      status: true, username: role === 'super' ? 'root' : 'admin',
      role, session_kind: kind || undefined,
    });
    if (method === 'router.login') return reply({ status: true, role });
    if (method === 'mesh.ddns.get') return reply({ enabled: false });
    if (method === 'router.wwa.get') return reply({ enabled: false, allowed_ip: [] });
    if (method === 'mesh.mode.get' || method === 'router.mode.get') return reply({ mode: 'router' });
    if (method === 'router.is_initial') return reply({ status: initial });
    if (method === 'router.operation.query') {
      observations.push(params.id);
      return reply(state.unknown ? { status: 'unknown' } : { status: 'settled', outcome: 'completed' });
    }
    if (!method.startsWith('router.ssh.')) return route.fallback();
    calls.push(method);
    if (state.denied) return route.fulfill({ status: 403, json: { error: { code: 403 } } });
    if (method === 'router.ssh.get' && state.failedReads > 0) {
      state.failedReads--;
      return route.abort('timedout');
    }
    if (method === 'router.ssh.get') return reply({
      service: state.missing ? {} : { enabled: state.enabled, running: state.enabled, supported: true },
      list: state.missing ? { incomplete: true } : { keys: items, incomplete: state.incomplete || undefined, now: 150 },
    });
    if (method !== 'router.ssh.update') return route.fulfill({ status: 404 });
    writes.push({ method, params });
    if (state.failure && state.failure !== 'apply-failed') {
      if (state.failure === 'forbidden') return route.fulfill({ status: 403, json: { error: { code: 403 } } });
      const addIndex = state.failure === 'invalid-key' && params.add?.length > 1 ? { add_index: 1 } : {};
      return route.fulfill({ status: state.failure === 'batch-too-large' ? 413 : 422,
        json: { error: { code: 109999, reason: state.failure, ...addIndex } } });
    }
    const applyFiles = () => {
      for (const fingerprint of params.remove || []) {
        const index = items.findIndex((row: any) => row.managed && row.fingerprint === fingerprint);
        if (index !== -1) items.splice(index, 1);
      }
      for (const add of params.add || []) {
        const fingerprint = add.public_key === p256Second ? fingerprintSecond :
          add.public_key === p256Third ? fingerprintThird : 'new-test-key-fingerprint';
        items.push({ ...key, name: add.name, type: add.public_key.split(' ')[0], fingerprint, expires_at: 0 });
      }
    };
    applyFiles();
    if (state.failure === 'apply-failed') return route.fulfill({
      status: 500, json: { error: { code: 109999, reason: 'apply-failed' }, async: { id, status: 'settled' } },
    });
    if (typeof params.enabled === 'boolean' && !state.stale) state.enabled = params.enabled;
    return route.fulfill({ status: 202, json: { async: { id, status: 'active' }, result: { pending: true } } });
  });
  await page.goto(login ? '/web/login' : path);
  return { calls, writes, state, observations, trace };
}

for (const [role, kind, initial] of [
  ['admin', 'account', false], ['super', 'bootstrap', false], ['super', '', false], ['super', 'account', true],
] as const) {
  test('SSH direct access denied: ' + role + '/' + kind + '/' + initial, async ({ page }) => {
    const { calls } = await setup(page, role, kind, initial);
    await expect(page).toHaveURL(/\/web\/dashboard/);
    await expect(page.locator('[data-e2e="ssh-page"]')).toHaveCount(0);
    expect(calls).toEqual([]);
  });
}

test('SSH root drafts a rotation and switch, then sends one update and can recheck only that ID', async ({ page }) => {
  const { calls, writes, state, observations } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const submit = section.locator('[data-e2e="ssh-submit"]');
  const remove = section.locator('[data-e2e="ssh-delete"]');
  await expect(section).toContainText('External (read-only)');
  await expect(section).toContainText('Unrecognized (read-only)');
  await expect(section).toContainText('Expired, awaiting cleanup');
  await expect(section).toContainText(key.fingerprint);
  await expect(section).not.toContainText(pub);
  await expect(remove).toHaveCount(1);
  await expect(section.getByRole('button', { name: 'Refresh' })).toHaveCount(0);
  await expect(submit).toBeDisabled();
  const service = section.locator('[data-e2e="ssh-switch"] .mk-switch__inner');
  await service.click();
  await service.click();
  await expect(submit).toBeDisabled();
  await service.click();
  await remove.click();
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: key.fingerprint })).toHaveCount(0);
  const tail = section.locator('[data-e2e="ssh-new-row"]');
  await tail.locator('[data-e2e="ssh-name"]').fill('One');
  await tail.locator('[data-e2e="ssh-public"]').fill(p256);
  await tail.locator('[data-e2e="ssh-public"]').press('Enter');
  const duration = tail.locator('[data-e2e="ssh-duration"]');
  await expect(duration.locator('input')).toHaveValue('24 hours');
  await duration.locator('.select').click();
  await duration.getByText('Permanent', { exact: true }).click();
  expect(writes).toEqual([]);
  expect(calls).toEqual(['router.ssh.get']);
  await expect(section).toContainText('Listening');
  await submit.click();
  await page.locator('.dialog-buttons button').first().click();
  expect(writes).toEqual([]);
  state.unknown = true;
  await submit.click();
  await page.locator('.dialog-buttons button').last().click();
  await expect(submit).toHaveText('Check status again');
  state.unknown = false;
  await submit.click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  await expect(section).toContainText('Stopped');
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: key.fingerprint })).toHaveCount(0);
  await expect(section.locator('[data-e2e="ssh-key"]')).toHaveCount(3);
  await expect(section.locator('[data-e2e="ssh-public"]')).toHaveValue('');
  await expect(submit).toBeDisabled();
  expect(observations).toEqual([id, id]);
  expect(writes).toEqual([{ method: 'router.ssh.update',
    params: { enabled: false, remove: [key.fingerprint], add: [{ name: 'One', public_key: p256, duration: 0 }] },
  }]);
  expect(calls.filter(name => name.endsWith('.get'))).toHaveLength(3);
});

test('SSH rejects a half-filled row before any other changes in the batch can be sent', async ({ page }) => {
  const { writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  await section.locator('[data-e2e="ssh-delete"]').click();
  await section.locator('[data-e2e="ssh-name"]').fill('Draft name only');
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(section.locator('.form-item-error')).toContainText('Enter one SSH public key line');
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: key.fingerprint })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('SSH only shows the warning when the displayed switch is explicitly off', async ({ page }) => {
  const { state, writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const service = section.locator('[data-e2e="ssh-switch"] .mk-switch__inner');
  const warning = section.locator('[data-e2e="ssh-disable-warning"]');
  await expect(service).toBeVisible();
  await expect(warning).toHaveCount(0);
  await service.click();
  await expect(warning).toContainText('Turning off SSH may interrupt');
  await service.click();
  await expect(warning).toHaveCount(0);

  state.enabled = false;
  await page.reload();
  await expect(warning).toBeVisible();
  await service.click();
  await expect(warning).toHaveCount(0);
  state.missing = true;
  await page.reload();
  await expect(section).toContainText('Listener: Unknown');
  await expect(warning).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('SSH delete removes the row immediately and saves without a confirmation', async ({ page }) => {
  const { state, writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  await expect(section.locator('[data-e2e="ssh-switch"]')).toBeVisible();
  state.enabled = false;
  await page.reload();
  await expect(section.locator('[data-e2e="ssh-disable-warning"]')).toBeVisible();
  const row = section.locator('[data-e2e="ssh-key"]').filter({ hasText: key.fingerprint });
  const remove = row.locator('[data-e2e="ssh-delete"]');
  const submit = section.locator('[data-e2e="ssh-submit"]');
  const dialog = page.locator('.dialog-container');
  await expect(section.locator('[data-e2e="ssh-delete"]')).toHaveCount(1); // Other rows are read-only.
  await remove.click();
  await expect(row).toHaveCount(0);
  await expect(section.getByRole('button', { name: 'Undo removal' })).toHaveCount(0);
  await expect(section.getByText('Pending removal')).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  await expect(submit).toBeEnabled();
  expect(writes).toEqual([]);
  await submit.click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
  expect(writes).toEqual([{ method: 'router.ssh.update', params: { remove: [key.fingerprint] } }]);
});

test('SSH stages three ordinary rows, deletes the middle, saves the remaining pair in order and opens the next row', async ({ page }) => {
  await page.setViewportSize({ width: 1277, height: 940 });
  const { writes, calls, observations } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const inputRow = section.locator('[data-e2e="ssh-new-row"]');
  const add = inputRow.locator('[data-e2e="ssh-add"]');
  const name = inputRow.locator('[data-e2e="ssh-name"]');
  const input = inputRow.locator('[data-e2e="ssh-public"]');
  const submit = section.locator('[data-e2e="ssh-submit"]');
  const current = section.locator('[data-e2e="ssh-key"]').filter({ hasText: key.fingerprint });
  const row = value => section.locator('[data-e2e="ssh-key"]').filter({ hasText: value });
  const coords = (el: Element) => Array.from(el.children).map(node => Math.round(node.getBoundingClientRect().left));
  const labels = () => section.locator('[data-e2e="ssh-key"] > :first-child').allTextContents();

  await expect(add).toHaveText('Add public key');
  await expect(add).toBeDisabled();
  await name.fill(exampleName);
  await input.fill('122');
  await add.click();
  await expect(inputRow.locator('.form-item').filter({ has: page.locator('[data-e2e="ssh-public"]') }).locator('.error-message'))
    .toContainText('Enter one SSH public key line');
  await expect(row(exampleName)).toHaveCount(0);

  const draft = [
    { name: 'F9 first', public_key: p256Second, duration: 86400 },
    { name: 'F9 middle', public_key: p256, duration: 86400 },
    { name: 'F9 last', public_key: p256Third, duration: 86400 },
  ];
  for (const entry of draft) {
    await name.fill(entry.name);
    await input.fill(entry.public_key);
    await input.press('Enter');
    await expect(row(entry.name)).toHaveCount(0);
    await add.click();
    await expect(row(entry.name)).toContainText('ecdsa-sha2-nistp256');
    await expect(row(entry.name)).toContainText('24 hours');
    await expect(row(entry.name).locator('code')).toHaveCount(0);
    expect(await row(entry.name).evaluate(coords)).toEqual(await current.evaluate(coords));
    await expect(row(entry.name).locator('[data-e2e="ssh-delete"]')).toHaveText(
      await current.locator('[data-e2e="ssh-delete"]').innerText());
    await expect(inputRow).toBeVisible();
    await expect(name).toHaveValue('');
    await expect(input).toHaveValue('');
    await expect(add).toBeDisabled();
  }
  for (const label of ['Ready to save', 'Edit', 'Clear draft', 'Undo removal']) {
    await expect(section.getByText(label, { exact: true })).toHaveCount(0);
  }
  await name.fill('Duplicate name is irrelevant');
  await input.fill(p256Third + ' different comment');
  await add.click();
  await expect(inputRow.locator('.error-message:visible')).toContainText('This key already exists');
  await expect(row('Duplicate name is irrelevant')).toHaveCount(0);
  await name.fill('');
  await input.fill('');

  await row('F9 middle').locator('[data-e2e="ssh-delete"]').click();
  await expect(row('F9 middle')).toHaveCount(0);
  expect((await labels()).map(text => text.trim()).slice(-2)).toEqual(['F9 first', 'F9 last']);
  await current.locator('[data-e2e="ssh-delete"]').click();
  await expect(current).toHaveCount(0);
  await expect(page.locator('.dialog-container')).toHaveCount(0);
  expect(calls).toEqual(['router.ssh.get']);
  expect(writes).toEqual([]);

  await submit.click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  await expect(page.locator('.dialog-container')).toHaveCount(0);
  await expect(row('F9 first').locator('code')).toHaveText(fingerprintSecond);
  await expect(row('F9 last').locator('code')).toHaveText(fingerprintThird);
  await expect(row('F9 middle')).toHaveCount(0);
  expect((await labels()).map(text => text.trim()).slice(-2)).toEqual(['F9 first', 'F9 last']);
  await expect(name).toHaveValue('');
  await expect(input).toHaveValue('');
  await expect(inputRow.locator('[data-e2e="ssh-duration"] input')).toHaveValue('24 hours');
  await expect(submit).toBeDisabled();
  expect(writes).toEqual([{ method: 'router.ssh.update',
    params: { remove: [key.fingerprint], add: [draft[0], draft[2]] } }]);
  expect(observations).toEqual([id]);
  expect(calls).toEqual(['router.ssh.get', 'router.ssh.update', 'router.ssh.get']);
});

test('SSH blocks a split Base64 body on Add and Save without losing the earlier row', async ({ page }) => {
  const { calls, writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const next = section.locator('[data-e2e="ssh-new-row"]');
  const name = next.locator('[data-e2e="ssh-name"]');
  const input = next.locator('[data-e2e="ssh-public"]');
  const add = next.locator('[data-e2e="ssh-add"]');
  const save = section.locator('[data-e2e="ssh-submit"]');
  const first = section.locator('[data-e2e="ssh-key"]').filter({ hasText: 'First key' });
  await name.fill('First key');
  await input.fill(p256Second);
  await add.click();
  await expect(first).toBeVisible();
  const broken = p256.replace('AAAAE2V', 'AAAAE2 V');
  await name.fill('Second key');
  await input.fill(broken);
  for (const action of [add, save]) {
    await action.click();
    await expect(next.locator('.form-item').filter({ has: page.locator('[data-e2e="ssh-public"]') }).locator('.error-message:visible'))
      .toContainText('Copy the full public key');
    await expect(first).toBeVisible();
    await expect(input).toHaveValue(broken);
    expect(writes).toEqual([]);
    expect(calls).toEqual(['router.ssh.get']);
  }
  await input.fill(p256Second.replace(/=+$/, '') + ' different comment');
  await add.click();
  await expect(next.locator('.error-message:visible')).toContainText('already');
  expect(writes).toEqual([]);
  await input.fill(p256 + ' laptop note');
  await add.click();
  await expect(input).toHaveValue('');
  expect(writes).toEqual([]);
  await save.click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].params.add.map(item => item.public_key)).toEqual([p256Second, p256 + ' laptop note']);
});

test('SSH restores the indexed invalid row for correction without discarding the other draft', async ({ page }) => {
  const { state, writes } = await setup(page);
  state.failure = 'invalid-key';
  const section = page.locator('[data-e2e="ssh-page"]');
  const inputRow = section.locator('[data-e2e="ssh-new-row"]');
  const input = inputRow.locator('[data-e2e="ssh-public"]');
  const name = inputRow.locator('[data-e2e="ssh-name"]');
  const add = inputRow.locator('[data-e2e="ssh-add"]');
  await name.fill('F9 valid first');
  await input.fill(p256Second);
  await add.click();
  await name.fill('F9 invalid second');
  await input.fill(p256);
  await add.click();
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(inputRow.locator('.error-message:visible')).toContainText('Enter one SSH public key line');
  await expect(name).toHaveValue('F9 invalid second');
  await expect(input).toHaveValue(p256);
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: 'F9 valid first' })).toBeVisible();
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: 'F9 invalid second' })).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].params.add).toHaveLength(2);
});

for (const [reason, message] of [
  ['batch-too-large', 'This batch is too large. Save fewer keys at a time.'],
  ['key-limit', 'Up to 32 managed SSH keys can be saved.'],
]) {
  test('SSH keeps all drafts editable after the router rejects ' + reason, async ({ page }) => {
    const { state, writes, observations } = await setup(page);
    state.failure = reason;
    const section = page.locator('[data-e2e="ssh-page"]');
    const inputRow = section.locator('[data-e2e="ssh-new-row"]');
    for (const [name, publicKey] of [['Draft one', p256Second], ['Draft two', p256Third]]) {
      await inputRow.locator('[data-e2e="ssh-name"]').fill(name);
      await inputRow.locator('[data-e2e="ssh-public"]').fill(publicKey);
      await inputRow.locator('[data-e2e="ssh-add"]').click();
    }
    const submit = section.locator('[data-e2e="ssh-submit"]');
    await submit.click();
    await expect(page.locator('.toast-container')).toContainText(message);
    await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: 'Draft one' })).toBeVisible();
    await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: 'Draft two' })).toBeVisible();
    await expect(submit).toBeEnabled();
    expect(writes).toHaveLength(1);
    expect(observations).toEqual([]);
  });
}

function budgetDraft(target: number) {
  const commentUnit = '中"\\'; // Both UTF-8 and JSON escaping count on the wire.
  const entries = [p256, p256Second, p256Third, pub].map((publicKey, n) => ({
    name: '预算 ' + (n + 1),
    public_key: publicKey + ' ' + (n < 3 ? commentUnit.repeat(1150) : ''),
    duration: 86400,
  }));
  const body = () => JSON.stringify({ method: 'router.ssh.update', params: { add: entries } });
  const remaining = target - Buffer.byteLength(body());
  const unitBytes = Buffer.byteLength(JSON.stringify(commentUnit)) - 2;
  entries[3].public_key += commentUnit.repeat(Math.floor(remaining / unitBytes)) + 'x'.repeat(remaining % unitBytes);
  expect(Buffer.byteLength(body())).toBe(target);
  expect(body().length).toBeLessThan(target);
  expect(entries.every(entry => Buffer.byteLength(entry.public_key) <= 8192)).toBe(true);
  return entries;
}

for (const target of [32768, 32769]) {
  test('SSH checks the serialized CGI body at ' + target + ' UTF-8 bytes', async ({ page }) => {
    const { state, writes, observations } = await setup(page);
    const section = page.locator('[data-e2e="ssh-page"]');
    const next = section.locator('[data-e2e="ssh-new-row"]');
    const submit = section.locator('[data-e2e="ssh-submit"]');
    const row = (name: string) => section.locator('[data-e2e="ssh-key"]').filter({ hasText: name });
    const entries = budgetDraft(target);
    const bodies: Buffer[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/app' && request.postDataJSON()?.method === 'router.ssh.update') {
        const body = request.postDataBuffer();
        if (body) bodies.push(body);
      }
    });
    for (const entry of entries) {
      await next.locator('[data-e2e="ssh-name"]').fill(entry.name);
      await next.locator('[data-e2e="ssh-public"]').fill(entry.public_key);
      await next.locator('[data-e2e="ssh-add"]').click();
      await expect(row(entry.name)).toBeVisible();
    }
    expect(writes).toEqual([]);
    if (target === 32768) {
      // The raw bound lets this through. Independent lower-limit errors remain editable.
      state.failure = 'batch-too-large';
      await submit.click();
      await expect(page.locator('.toast-container')).toContainText('This batch is too large. Save fewer keys at a time.');
      expect(bodies.map(body => body.length)).toEqual([32768]);
      expect(writes).toEqual([{ method: 'router.ssh.update', params: { add: entries } }]);
      await expect(submit).toBeEnabled();
      return;
    }
    await submit.click();
    await expect(page.locator('.toast-container')).toContainText('This batch is too large. Save fewer keys at a time.');
    expect(bodies).toEqual([]);
    expect(writes).toEqual([]);
    expect(observations).toEqual([]);
    await expect(submit).toBeEnabled();
    for (const entry of entries) await expect(row(entry.name)).toBeVisible();
    // Keep a single key so this run also stays safely inside the RouterWeb/Suite params limit.
    for (const entry of entries.slice(1)) {
      await row(entry.name).locator('[data-e2e="ssh-delete"]').click();
      await expect(row(entry.name)).toHaveCount(0);
    }
    expect(bodies).toEqual([]);
    expect(writes).toEqual([]);
    await submit.click();
    await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
    const expected = { method: 'router.ssh.update', params: { add: [entries[0]] } };
    expect(bodies.map(body => body.toString('utf8'))).toEqual([JSON.stringify(expected)]);
    expect(writes).toEqual([expected]);
    expect(observations).toEqual([id]);
    await expect(row(entries[0].name).locator('code')).toBeVisible();
    await expect(next.locator('[data-e2e="ssh-public"]')).toHaveValue('');
  });
}

test('SSH normal login enables Advanced Settings entry without a reload', async ({ page }) => {
  await setup(page, 'super', 'account', false, true);
  await page.locator('.login-form input').first().fill('fixture');
  await page.locator('.login-form button').click();
  await expect(page).toHaveURL(/\/web\/dashboard/);
  await page.locator('[data-e2e="nav-advance"]').click();
  await page.getByText('SSH', { exact: true }).first().click();
  await expect(page.locator('[data-e2e="ssh-page"]')).toContainText('SSH service');
});

test('SSH completed receipt with stale readback is not shown as success', async ({ page }) => {
  const { state, writes } = await setup(page);
  state.stale = true;
  const section = page.locator('[data-e2e="ssh-page"]');
  await section.locator('[data-e2e="ssh-switch"] .mk-switch__inner').click();
  await section.locator('[data-e2e="ssh-submit"]').click();
  await page.locator('.dialog-buttons button').last().click();
  await expect(section).toContainText('The result is not confirmed.');
  await expect(section).toContainText('Listening');
  expect(writes).toHaveLength(1);
});

test('SSH deletion is not verified by absence from an incomplete list', async ({ page }) => {
  const { state, writes, observations } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  state.incomplete = true;
  await section.locator('[data-e2e="ssh-delete"]').click();
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(section).toContainText('The result is not confirmed.');
  await expect(section).toContainText('Some keys cannot be verified.');
  await expect(section.locator('[data-e2e="ssh-delete"]')).toHaveCount(0);
  await expect(page.locator('.toast-container')).not.toBeVisible();
  expect(writes).toHaveLength(1);
  expect(observations).toEqual([id]);
  state.incomplete = false;
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  expect(writes).toHaveLength(1);
  expect(observations).toEqual([id]);
});

test('SSH completed add waits for a full GET before opening the next row without resubmitting', async ({ page }) => {
  const { state, writes, observations, calls } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const row = section.locator('[data-e2e="ssh-new-row"]');
  const submit = section.locator('[data-e2e="ssh-submit"]');
  await expect(section.locator('[data-e2e="ssh-key"]')).toHaveCount(3);
  state.missing = true;
  await row.locator('[data-e2e="ssh-name"]').fill('Test');
  await row.locator('[data-e2e="ssh-public"]').fill(pub);
  await row.locator('[data-e2e="ssh-add"]').click();
  await submit.click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  await expect(section).toContainText('Some keys cannot be verified.');
  await expect(section).not.toContainText('No public keys');
  await expect(section).not.toContainText('The result is not confirmed.');
  await expect(row).toHaveCount(0);
  await expect(submit).toHaveText('Check status again');
  state.missing = false;
  await submit.click();
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: 'Test' }).locator('code'))
    .toHaveText('new-test-key-fingerprint');
  await expect(row).toBeVisible();
  await expect(row.locator('[data-e2e="ssh-public"]')).toHaveValue('');
  await expect(submit).toBeDisabled();
  expect(writes).toHaveLength(1);
  expect(observations).toEqual([id]);
  expect(calls.filter(method => method === 'router.ssh.get')).toHaveLength(3);
});

test('SSH uses the common shell during slow CGI reads and does not re-probe on a sidebar click', async ({ page }) => {
  const probes = await setup(page, 'super', 'account', false, true);
  await page.locator('.login-form input').first().fill('fixture');
  await page.locator('.login-form button').click();
  await expect(page).toHaveURL(/\/web\/dashboard/);
  await page.locator('[data-e2e="nav-advance"]').click();
  const aside = page.locator('.left-aside');
  const ssh = aside.locator('[data-e2e="aside-ssh"]');
  const loading = page.locator('[data-e2e="global-loading"]');
  await expect(ssh).toBeVisible();
  const facts: any[] = [];
  // Begin on two views in the same lazy chunk, so the following SSH click is warm.
  for (const [nav, card] of [['ddns', 'ddns-form-card'], ['wwa', 'wwa-form-card']]) {
    probes.state.delayed = nav;
    await aside.locator('[data-e2e="aside-' + nav + '"]').click();
    const box = page.locator('[data-e2e="' + card + '"]');
    await expect(box).toBeVisible();
    await page.waitForTimeout(650);
    facts.push([nav, await ssh.isVisible(), await loading.isVisible(),
      await box.evaluate(el => [getComputedStyle(el).paddingLeft,
        getComputedStyle(el.closest('.page-content__main')!).paddingLeft])]);
    await expect(loading).toHaveCount(0, { timeout: 6500 });
  }
  probes.state.delayed = 'ssh';
  const navStart = probes.trace.length;
  await ssh.click();
  await page.waitForTimeout(650);
  facts.push(['ssh.pending', await ssh.isVisible(), await loading.isVisible()]);
  const target = page.locator('[data-e2e="ssh-page"]');
  await expect(target).toBeVisible({ timeout: 8500 });
  await expect(target).toContainText('Listening');
  facts.push(['ssh.loaded', await ssh.isVisible(),
    await target.locator('.page-content').evaluate(el => {
      const card = el.querySelector('.card');
      const main = el.querySelector('.page-content__main');
      return [card ? getComputedStyle(card).paddingLeft : null, main ? getComputedStyle(main).paddingLeft : null];
    })]);
  const rpc = probes.trace.slice(navStart);
  console.log('SSH layout and delayed CGI probe', JSON.stringify({ facts, rpc }));
  expect(facts).toEqual([
    ['ddns', true, true, ['15px', '20px']],
    ['wwa', true, false, ['15px', '20px']],
    ['ssh.pending', true, true],
    ['ssh.loaded', true, ['15px', '20px']],
  ]);
  expect(rpc).toEqual(['router.ssh.get']);
});


test('SSH revocation clears the sidebar and form without issuing a write', async ({ page }) => {
  const { state, writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  await expect(section).toContainText('Listening');
  await expect(page.locator('[data-e2e="aside-ssh"]')).toBeVisible();
  state.denied = true;
  await page.reload();
  await expect(page.locator('[data-e2e="aside-ssh"]')).toHaveCount(0);
  await expect(section.locator('[data-e2e="ssh-submit"]')).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('SSH shared input does not flatten a multiline paste into one key', async ({ page }) => {
  const { writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  await expect(section).toContainText('Listening');
  const input = section.locator('[data-e2e="ssh-public"]');
  expect(await input.evaluate((field, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    return field.dispatchEvent(new ClipboardEvent('paste', { cancelable: true, bubbles: true, clipboardData }));
  }, pub + '\n' + pub)).toBe(false);
  await expect(input).toHaveValue('');
  await expect(section.locator('.form-item-error')).toContainText('Enter one SSH public key line');
  await expect(section.locator('[data-e2e="ssh-submit"]')).toBeDisabled();
  expect(writes).toEqual([]);
});

test('SSH mobile keeps the standard page header and content gutter', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  await expect(section.locator('.page-header')).toHaveText('SSH');
  await expect(section.locator('.page-content__main')).toHaveCSS('padding-left', '20px');
  await expect(section.locator('[data-e2e="ssh-name"]')).toBeVisible();
});

test('SSH 122 shows a public-key error without submitting the allowed name', async ({ page }) => {
  const { writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const name = section.locator('[data-e2e="ssh-name"]');
  const input = section.locator('[data-e2e="ssh-public"]');
  const nameField = section.locator('[data-e2e="ssh-new-row"] > .form-item').filter({ has: page.locator('[data-e2e="ssh-name"]') });
  const publicKeyField = section.locator('[data-e2e="ssh-new-row"] > .form-item').filter({ has: page.locator('[data-e2e="ssh-public"]') });
  await name.fill(exampleName);
  await input.fill('122');
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(publicKeyField.locator('.error-message')).toContainText('Enter one SSH public key line');
  await expect(nameField.locator('.error-message')).not.toBeVisible();
  await expect(name).toHaveValue(exampleName);
  await expect(section.locator('[data-e2e="ssh-key-list"]'))
    .not.toContainText('Invalid settings');
  expect(writes).toEqual([]);

  await input.fill(pub);
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  expect(writes).toEqual([{ method: 'router.ssh.update',
    params: { add: [{ name: exampleName, public_key: pub, duration: 86400 }] } }]);
});

test('SSH accepts a normally generated P-256 key with the same name', async ({ page }) => {
  const { writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  await section.locator('[data-e2e="ssh-name"]').fill(exampleName);
  await section.locator('[data-e2e="ssh-public"]').fill(p256);
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(page.locator('.toast-container')).toContainText('The operation has completed.');
  expect(writes).toEqual([{ method: 'router.ssh.update',
    params: { add: [{ name: exampleName, public_key: p256, duration: 86400 }] } }]);
});

test('SSH shows the byte-length name rule on the name input', async ({ page }) => {
  const { writes } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const name = section.locator('[data-e2e="ssh-name"]');
  await name.fill('积'.repeat(22));
  await section.locator('[data-e2e="ssh-public"]').fill(pub);
  await section.locator('[data-e2e="ssh-submit"]').click();
  await expect(section.locator('[data-e2e="ssh-new-row"] > .form-item').filter({ has: page.locator('[data-e2e="ssh-name"]') }).locator('.error-message'))
    .toContainText('64 UTF-8 bytes');
  expect(writes).toEqual([]);
});

for (const [reason, message] of [
  ['invalid-key', 'Enter one SSH public key line'],
  ['apply-failed', 'Could not finish saving all changes.'],
  ['forbidden', 'SSH settings require an initialized router and a root account.'],
]) {
  test('SSH handles the authoritative ' + reason + ' reply in the right place', async ({ page }) => {
    const { state, writes, observations, calls } = await setup(page);
    state.failure = reason;
    const section = page.locator('[data-e2e="ssh-page"]');
    const keyField = section.locator('[data-e2e="ssh-new-row"] > .form-item').filter({ has: page.locator('[data-e2e="ssh-public"]') });
    await section.locator('[data-e2e="ssh-name"]').fill(exampleName);
    // Simulate an authoritative rejection despite passing the static input checks.
    await section.locator('[data-e2e="ssh-public"]').fill(reason === 'invalid-key' ? p256 : pub);
    await section.locator('[data-e2e="ssh-add"]').click();
    await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: exampleName })).toBeVisible();
    await section.locator('[data-e2e="ssh-submit"]').click();
    if (reason === 'invalid-key') {
      await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: exampleName })).toHaveCount(0);
      await expect(section.locator('[data-e2e="ssh-public"]')).toBeEnabled();
      await expect(keyField.locator('.error-message')).toContainText(message);
      await expect(page.locator('.toast-container')).toHaveCount(0);
    } else if (reason === 'apply-failed') {
      await expect(section.locator('[data-e2e="ssh-operation-status"]')).toContainText(message);
      await expect(section.locator('[data-e2e="ssh-operation-status"]')).toContainText('You can edit again.');
      await expect(section.locator('[data-e2e="ssh-submit"]')).toBeDisabled(); // Clean draft, not a locked form.
      await expect(section.getByText('new-test-key-fingerprint')).toBeVisible();
      await expect(section.locator('[data-e2e="ssh-name"]')).toBeEnabled();
      await expect(section.locator('[data-e2e="ssh-public"]')).toHaveValue('');
      await expect(page.locator('.toast-container')).toHaveCount(0);
      expect(observations).toEqual([]);
      expect(calls).toEqual(['router.ssh.get', 'router.ssh.update', 'router.ssh.get']);
    } else {
      await expect(page.locator('.toast-container')).toContainText(message);
      await expect(section.locator('.form-item-error')).toHaveCount(0);
    }
    await expect(section.locator('[data-e2e="ssh-key"]')
      .filter({ hasText: message })).toHaveCount(0);
    await expect(section.locator('[data-e2e="ssh-key-list"]').getByText(message, { exact: false }))
      .toHaveCount(reason === 'invalid-key' ? 1 : 0);
    expect(writes).toHaveLength(1);
  });
}

test('SSH failed mixed update retries only GET when readback times out, then clears the draft', async ({ page }) => {
  const { state, writes, observations, calls } = await setup(page);
  const section = page.locator('[data-e2e="ssh-page"]');
  const submit = section.locator('[data-e2e="ssh-submit"]');
  const status = section.locator('[data-e2e="ssh-operation-status"]');
  await expect(section).toContainText('Listening');
  await section.locator('[data-e2e="ssh-switch"] .mk-switch__inner').click();
  await section.locator('[data-e2e="ssh-delete"]').click();
  await section.locator('[data-e2e="ssh-name"]').fill('Rotation');
  await section.locator('[data-e2e="ssh-public"]').fill(p256);
  state.failure = 'apply-failed';
  state.failedReads = 1;
  await submit.click();
  await page.locator('.dialog-buttons button').last().click();

  await expect(submit).toHaveText('Check status again');
  await expect(submit).toBeEnabled();
  await expect(status).toContainText('Could not finish saving all changes.');
  await expect(status).toContainText('Check the current settings again.');
  await expect(section.locator('[data-e2e="ssh-name"]')).toBeDisabled();
  expect(writes[0].params.add).toEqual([{ name: 'Rotation', public_key: p256, duration: 86400 }]);
  expect(writes).toHaveLength(1);
  expect(observations).toEqual([]);
  expect(calls).toEqual(['router.ssh.get', 'router.ssh.update', 'router.ssh.get']);

  await submit.click();
  await expect(status).toContainText('You can edit again.');
  await expect(section).toContainText('Listening');
  await expect(section.getByText('new-test-key-fingerprint')).toBeVisible();
  await expect(section.locator('[data-e2e="ssh-key"]').filter({ hasText: key.fingerprint })).toHaveCount(0);
  await expect(section.locator('[data-e2e="ssh-name"]')).toBeEnabled();
  await expect(section.locator('[data-e2e="ssh-name"]')).toHaveValue('');
  await expect(section.locator('[data-e2e="ssh-public"]')).toHaveValue('');
  await expect(submit).toBeDisabled();
  await expect(page.getByText('The operation has completed.')).toHaveCount(0);
  await section.locator('[data-e2e="ssh-name"]').fill('New draft');
  await expect(submit).toBeEnabled();
  expect(writes).toHaveLength(1);
  expect(observations).toEqual([]);
  expect(calls).toEqual(['router.ssh.get', 'router.ssh.update', 'router.ssh.get', 'router.ssh.get']);
});

for (const width of [1277, 1680, 390]) {
  test('SSH one full-width settings card at viewport ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 940 });
    await setup(page);
    const section = page.locator('[data-e2e="ssh-page"]');
    const card = section.locator('.page-content__main > .card');
    await expect(card).toHaveCount(1);
    await expect(section.locator('.card')).toHaveCount(1);
    await expect(card.locator('[data-e2e="ssh-switch"]')).toBeVisible();
    await expect(card.locator('[data-e2e="ssh-key-list"]')).toBeVisible();
    const inputRow = card.locator('[data-e2e="ssh-new-row"]');
    await expect(inputRow.locator('[data-e2e="ssh-name"]')).toBeVisible();
    await expect(card.locator('[data-e2e="ssh-submit"]')).toBeVisible();
    await expect(card.locator('.table-body > :last-child')).toHaveAttribute('data-e2e', 'ssh-new-row');

    const geometry = await card.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const main = el.parentElement!;
      const style = getComputedStyle(main);
      const cells = (row: Element) => Array.from(row.children).map(node =>
        Math.round(node.getBoundingClientRect().left));
      const inputRow = el.querySelector('[data-e2e="ssh-new-row"]')!;
      const existing = el.querySelector('[data-e2e="ssh-key"]')!;
      const head = el.querySelector('.table-header');
      const table = inputRow.closest('.table')!;
      return {
        card: rect.width, available: main.getBoundingClientRect().width -
          parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        cardRight: rect.right,
        newRow: cells(inputRow), existing: cells(existing), header: head && cells(head),
        overflow: table.scrollWidth > table.clientWidth + 1,
      };
    });
    console.log('SSH aligned rows', width, JSON.stringify(geometry));
    expect(Math.abs(geometry.card - geometry.available)).toBeLessThanOrEqual(1);
    expect(geometry.cardRight).toBeLessThanOrEqual(width);
    expect(geometry.overflow).toBe(false);
    expect(geometry.newRow).toEqual(geometry.existing);
    expect(new Set(geometry.newRow).size).toBe(width < 769 ? 1 : 4);
    if (width >= 769) expect(geometry.newRow).toEqual(geometry.header);
  });
}


for (const width of [1277, 1680, 390]) {
  test('SSH real input positions stay stable around long field errors at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 940 });
    const { writes } = await setup(page, 'super', 'account', false, false, 'de-DE');
    const row = page.locator('[data-e2e="ssh-new-row"]');
    const name = row.locator('[data-e2e="ssh-name"]');
    const input = row.locator('[data-e2e="ssh-public"]');
    await expect(row).toBeVisible();

    const geometry = () => row.evaluate(el => {
      const fields = [...el.querySelectorAll('.form-item')];
      const inputs = fields.map(field => field.querySelector('input')!);
      const rc = el.getBoundingClientRect();
      const bounds = inputs.map(input => ({ top: input.getBoundingClientRect().top - rc.top,
        bottom: input.getBoundingClientRect().bottom - rc.top, left: input.getBoundingClientRect().left }));
      return {
        bounds,
        track: fields.map(field => parseFloat(getComputedStyle(field).gridTemplateRows.split(' ')[1])),
        errors: fields.map(field => {
          const e = field.querySelector('.error-message')!;
          const range = document.createRange();
          range.selectNodeContents(e);
          const lines = new Set(Array.from(range.getClientRects()).map(rect => rect.top)).size;
          return { height: e.getBoundingClientRect().height, lines, scroll: e.scrollWidth, width: e.clientWidth };
        }),
        overflow: el.scrollWidth > el.clientWidth + 1,
      };
    });
    const before = await geometry();
    await name.fill('积'.repeat(22));
    await input.fill('122');
    await row.locator('[data-e2e="ssh-add"]').click();
    await expect(row.locator('.error-message:visible')).toHaveCount(2);
    const after = await geometry();
    console.log('SSH field geometry', width, JSON.stringify({ before, after }));
    expect(before.track.every(n => n >= 32)).toBe(true);
    expect(after.errors.some(e => e.lines >= 2)).toBe(true);
    expect(after.errors.every(e => e.scroll <= e.width + 1)).toBe(true);
    expect(after.overflow).toBe(false);
    const within = (ys: number[]) => Math.max(...ys) - Math.min(...ys);
    if (width >= 769) {
      expect(within(before.bounds.map(b => b.top))).toBeLessThanOrEqual(1);
      expect(within(after.bounds.map(b => b.top))).toBeLessThanOrEqual(1);
      after.bounds.forEach((b, i) => expect(Math.abs(b.top - before.bounds[i].top)).toBeLessThanOrEqual(1));
    } else {
      expect(Math.abs(after.bounds[0].top - before.bounds[0].top)).toBeLessThanOrEqual(1);
      after.bounds.slice(1).forEach((b, i) =>
        expect(b.top - after.bounds[i].bottom).toBeGreaterThanOrEqual(after.errors[i].height));
    }
    expect(writes).toEqual([]);
  });
}
