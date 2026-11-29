/* eslint-env mocha */
const { expect } = require('chai');
const fs = require('fs');
const vm = require('vm');

const page = fs.readFileSync('base/src/pages/bussiness/advance/log.vue', 'utf8');
const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
const component = vm.runInNewContext(script.replace('export default', 'component ='), {
  component: null,
  console: { error() {} }
});

function fixture(readEnabled) {
  const requests = [];
  const ctx = {
    ...component.data(),
    ...component.methods,
    enabled: true,
    increaseArray: ['previous log'],
    $loading: { open() {}, close() {} },
    $http: {
      async updateSyslogEnabled(_value, options) {
        expect(options.isReconnect).to.equal(true);
        requests.push('update');
        throw Error('timeout');
      },
      async getSyslogEnabled() {
        requests.push('get');
        return readEnabled();
      },
      async getSysLog() { requests.push('/log.log'); }
    }
  };
  return { ctx, requests };
}

describe('RouterWeb syslog switch', () => {
  for (const enabled of [true, false]) {
    it(`shows the confirmed ${enabled} state after an UPDATE timeout`, async () => {
      const { ctx, requests } = fixture(() => ({ data: { result: { enabled } } }));
      await ctx.updateEnabled();
      expect(ctx.enabled).to.equal(enabled);
      expect(requests).to.deep.equal(enabled ? ['update', 'get', '/log.log'] : ['update', 'get']);
    });
  }

  it('shows unknown and clears stale logs when readback is unavailable', async () => {
    const { ctx, requests } = fixture(() => { throw Error('unavailable'); });
    await ctx.updateEnabled();
    expect(ctx.enabled).to.equal(null);
    expect(ctx.increaseArray).to.deep.equal([]);
    expect(requests).to.deep.equal(['update', 'get']);
    expect(page).to.include('role="status"');
  });

  it('confirms state when HTTP 200 carries an invalid or failed update receipt', async () => {
    for (const data of ['<html></html>', { result: false }, { result: { status: false } }]) {
      const { ctx, requests } = fixture(() => ({ data: { result: { enabled: false } } }));
      ctx.$http.updateSyslogEnabled = async () => ({ data });
      await ctx.updateEnabled();
      expect(ctx.enabled).to.equal(false);
      expect(requests).to.deep.equal(['get']);
    }
  });

  it('accepts Suite and legacy successful receipts without a redundant readback', async () => {
    for (const result of [true, { status: true }]) {
      const { ctx, requests } = fixture(() => { throw Error('unexpected read'); });
      ctx.$http.updateSyslogEnabled = async () => ({ data: { result } });
      await ctx.updateEnabled();
      expect(ctx.enabled).to.equal(true);
      expect(requests).to.deep.equal(['/log.log']);
    }
  });

  it('refreshes log content without requesting the switch state', async () => {
    const { ctx, requests } = fixture(() => { throw Error('unexpected read'); });
    await ctx.getSyslog();
    expect(requests).to.deep.equal(['/log.log']);
  });
});
