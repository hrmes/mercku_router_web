/* eslint-env mocha */
const { expect } = require('chai');
const { isValidSsidText, isValidSsidLength, isFieldHasSpaces } = require('../../../base/src/util/util');
const { Models } = require('../../../base/src/util/constant');
const wifiRules = require('../../../base/src/mixins/wifi-rules').default;

describe('Wi-Fi SSID form rules', () => {
  it('accepts printable ASCII and preserves valid Unicode scalar sequences', () => {
    const printable = Array.from({ length: 95 }, (_, i) => ` ${String.fromCharCode(i + 32)}a `);
    const singles = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33));
    const unicode = ['中文', '！Ａ', '😀', 'e\u0301', '👩‍💻', '\u00a0', '\u3000'];
    [...printable, ...singles, ...unicode, ' \\n \\t \\b  '].forEach(value => {
      expect(isValidSsidText(value)).to.equal(true);
    });
  });

  it('rejects empty names, pure ASCII spaces, control codes and unpaired surrogates', () => {
    const c0 = Array.from({ length: 32 }, (_, i) => `a${String.fromCharCode(i)}b`);
    ['', '   ', ...c0, 'a\x7fb', '\ud800', '\udc00', '😀\ud800'].forEach(value => {
      expect(isValidSsidText(value)).to.equal(false);
    });
  });

  it('counts the original UTF-8 bytes and validates the actual derived name', () => {
    const ssid = ` ${'客'.repeat(10)} `;
    expect(isValidSsidLength(ssid.slice(1))).to.equal(true);
    expect(isValidSsidLength(ssid)).to.equal(true);
    expect(isValidSsidLength(`${ssid} `)).to.equal(false);
    expect(isValidSsidLength(`${ssid}_5G`)).to.equal(false);
  });

  it('allows Guest SSID commas and retains the password restrictions', () => {
    const context = { $t: key => key };
    const rules = wifiRules.methods.getAdvanceSSIDRule.call(context);
    const passwordRules = wifiRules.methods.getAdvancePasswordRule.call(context, Models.M6);
    expect(rules.every(item => item.rule(' Guest  Wi-Fi '))).to.equal(true);
    expect(rules.every(item => item.rule('Guest,Wi-Fi'))).to.equal(true);
    expect(passwordRules.every(item => item.rule('pw,fixture'))).to.equal(false);
    expect(isFieldHasSpaces(' wi-fi password ')).to.equal(false);
  });
});
