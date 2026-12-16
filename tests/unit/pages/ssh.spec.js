/* eslint-env mocha */
const { expect } = require('chai');
const { createHttp } = require('../../../unified/src/app/http/index.js');
const { bytes, durations, fieldErrors, keyIdentity, normalizedBytes, publicKeyProblem, validName } = require('../../../unified/src/pages/advance/ssh-key-fields');
const { createMenu } = require('../../../unified/src/app/menu/create-menu');
const { installGuards } = require('../../../unified/src/app/router/guards');
const { createRouteConfig } = require('../../../unified/src/app/router/create-router');
const { Role, RouterMode } = require('../../../base/src/util/constant');
const messages = require('../../../unified/src/profiles/customers/ssh-messages.json');

function check(role, mode, verified, twoRoles) {
  const context = { policy: { allow2LevelAdmin: twoRoles }, effectiveCapabilities: {} };
  const menu = createMenu(context, role, mode, verified);
  const shown = menu.some(group => group.children.some(item => item.name === 'ssh' && !item.disabled));
  let guard;
  installGuards({ beforeEach: fn => { guard = fn; } }, context, () => role, () => mode, () => verified);
  const route = createRouteConfig(context).find(item => item.name === 'ssh');
  let destination = 'not-called';
  guard(route, {}, arg => { destination = arg; });
  return [shown, destination];
}

describe('SSH access in Unified', () => {
  [true, false].forEach(policy => {
    Object.values(RouterMode).forEach(mode => {
      it('requires an initialized root account in ' + mode + ' with two levels=' + policy, () => {
        expect(check(Role.super, mode, true, policy)).to.deep.equal([true, undefined]);
        expect(check(Role.admin, mode, true, policy)).to.deep.equal([false, '/dashboard']);
        expect(check(Role.super, mode, false, policy)).to.deep.equal([false, '/dashboard']);
        expect(check(Role.super, mode, undefined, policy)).to.deep.equal([false, '/dashboard']);
      });
    });
  });
  it('translates every SSH string in each shipped language', () => {
    Object.values(messages).forEach(labels => {
      expect(Object.keys(labels)).to.deep.equal(Object.keys(messages['en-US']));
      expect(Object.values(labels).every(value => value.length > 0)).to.equal(true);
    });
  });
});

describe('SSH account revalidation', () => {
  const root = { data: { result: { status: true, username: 'root', role: 'super', session_kind: 'account' } } };
  const probe = { data: { method: 'router.is_login' } };

  it('keeps the existing menu during a positive refresh and rejects an older answer after logout', async () => {
    const changes = [];
    const http = createHttp({ store: { commit: (type, value) => changes.push([type, value]) } });
    let finish;
    http.isinitial = () => new Promise(resolve => { finish = resolve; });
    const waiting = http.onResponse(root, probe);
    expect(changes).to.deep.equal([]);
    await http.onResponse({}, { data: { method: 'router.logout' } });
    finish({ data: { result: { status: false } } });
    await waiting;
    expect(changes).to.deep.equal([['setSshRoot', false]]);
  });

  it('only restores access with current root and an affirmative initialized fact', async () => {
    const changes = [];
    const http = createHttp({ store: { commit: (type, value) => changes.push([type, value]) } });
    http.isinitial = async () => ({ data: { result: { status: false } } });
    await http.onResponse(root, probe);
    http.isinitial = async () => { throw new Error('initialization read failed'); };
    await http.onResponse(root, probe);
    await http.onResponse({ data: { result: { ...root.data.result, session_kind: 'bootstrap' } } }, probe);
    expect(changes).to.deep.equal([['setSshRoot', true], ['setSshRoot', false], ['setSshRoot', false]]);
  });
});

describe('SSH client field checks', () => {
  it('checks the actual UTF-8 name budget, not its alphabet or punctuation', () => {
    expect(validName(';;;积极jojo bobo ufufuf;;;;p;$$')).to.equal(true);
    expect(validName(' ' + '积'.repeat(21) + '! ')).to.equal(true);
    expect(validName('积'.repeat(22))).to.equal(false);
    expect(validName('only\ttabs')).to.equal(false);
    expect(validName('  ')).to.equal(false);
  });

  // ssh-keygen public fixtures shared with the Suite SSH contract tests.
  const rsa = 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAAgQDQBqwoW5xLsBUfPxkTatZc4J6Q6raQOJdh7/vwCaEiRpl/LqWZavnsw+WLffpSS461aPYGm6tzu4AKClYv0LSmkAexFcfAU8AOS1XewxMdjKinHma5zUURL+WmOKURMR5Vg+CpZKeWdv04/wIsdh0ravSYU7Ig779SXF/aG7tVjQ==';
  const p256 = 'ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBLt7+fUdjN+9voht+3MHLzTrMOUTz3GJUJljjQv1idhwfmW/bgCu+tLPsLOZvc4DP566KucETVEb2sqkTUSOlAg=';

  it('accepts complete RSA/P-256 lines, optional padding, comments and a terminal newline', () => {
    for (const key of [rsa, p256]) {
      const unpadded = key.replace(/=+$/, '');
      expect(publicKeyProblem(key)).to.equal('');
      expect(publicKeyProblem(' \t' + key.replace(' ', '\t') + ' local note\r\n')).to.equal('');
      expect(publicKeyProblem(unpadded + ' 中文\n')).to.equal('');
      expect(keyIdentity(unpadded + ' laptop')).to.equal(keyIdentity(key));
    }
  });

  it('rejects truncated, mislabelled and noncanonical key data before submitting', () => {
    for (const key of [
      'ssh-rsa A', 'ssh-rsa AA=', 'ssh-rsa AAAA local note', 'ecdsa-sha2-nistp256 AAAA',
      p256.replace('AAAAE2V', 'AAAAE2 V'), p256.replace('AAAAE2V', 'AAAAE2\tV'),
      p256.replace('ecdsa-sha2-nistp256', 'ssh-rsa'), p256.replace(/Ag=$/, 'Ah='),
      rsa.slice(0, -1), rsa.slice(0, -8), p256.replace(/=$/, 'A'),
    ]) expect(publicKeyProblem(key)).to.equal('ssh.keyBody');
    for (const key of ['122', 'ssh-ed25519 AAAA', rsa + '\n' + p256, p256 + ' a\u2028b']) {
      expect(publicKeyProblem(key)).to.equal('ssh.keyRule');
    }
    expect(publicKeyProblem(rsa.padEnd(8192, ' '))).to.equal('');
    expect(publicKeyProblem(rsa.padEnd(8193, ' '))).to.equal('ssh.keyLength');
    expect(publicKeyProblem('ssh-rsa ' + 'A'.repeat(4096))).to.equal('ssh.keyLength');
  });

  it('measures canonical IPC params without changing the raw key or counting comments', () => {
    const entry = { name: '中文', public_key: rsa, duration: 86400 };
    const payload = { remove: ['example'], enabled: true, add: [entry] };
    const raw = rsa.replace(/=+$/, '') + ' note '.repeat(100);
    const input = { ...payload, add: [{ ...entry, public_key: raw }] };
    expect(normalizedBytes(input)).to.equal(bytes(JSON.stringify(payload)));
    expect(input.add[0].public_key).to.equal(raw);
  });

  it('maps only domain field failures to the matching controls', () => {
    expect(fieldErrors.get('invalid-key')).to.deep.equal(['publicKeyField', 'ssh.keyRule']);
    expect(fieldErrors.get('invalid-name')).to.deep.equal(['nameField', 'ssh.nameRule']);
    expect(fieldErrors.get('invalid-duration')).to.deep.equal(['durationField', 'ssh.durationRule']);
    expect(fieldErrors.has('apply-failed')).to.equal(false);
    expect(fieldErrors.has('unknown-identity')).to.equal(false);
    expect(durations).to.deep.equal([3600, 86400, 604800, 2592000, 0]);
  });
});
