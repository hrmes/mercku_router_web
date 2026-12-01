import { expect } from 'chai';
import { ipReg, ipRegStrictWithCIDR } from '../../src/util/util';

/**
 * P6-PORTFW-CIDR-C1: the port-forward source field accepts a strict IPv4 or
 * IPv4/CIDR. The shared ipRegWithCIDR is intentionally not reused here (its
 * separators are unescaped, the last octet is optional, and prefixes like 033
 * pass); WireGuard keeps that existing validator.
 */
describe('port-forward remote IP/CIDR validator', () => {
  it('accepts strict IPv4 and every /0../32 prefix', () => {
    expect(ipRegStrictWithCIDR.test('10.90.4.10')).to.eql(true);
    expect(ipRegStrictWithCIDR.test('0.0.0.0')).to.eql(true);
    for (let prefix = 0; prefix <= 32; prefix += 1) {
      expect(ipRegStrictWithCIDR.test(`10.90.4.10/${prefix}`), `/${prefix}`).to.eql(true);
    }
  });

  it('rejects loose addresses, illegal prefixes and illegal characters', () => {
    for (const value of [
      '10.90.4.0/33', '10.90.4.0/032', '10.90.4.0/-1', '10.90.4.0/', '10.90.4.0/1.2',
      '10.90.4.0/22/8', '10.90.4', '10.90.4.', '10.90.4.256', '01.90.4.0',
      '10x90x4x0', '10a90b4c0', 'example.com', '::1', ' 10.90.4.0/22',
      '10.90.4.0 /22', '10.90.4.0/22 ',
    ]) {
      expect(ipRegStrictWithCIDR.test(value), value).to.eql(false);
    }
  });

  it('leaves the local IPv4 contract unchanged', () => {
    expect(ipReg.test('192.168.1.10')).to.eql(true);
    expect(ipReg.test('10.90.4.0/22')).to.eql(false);
    expect(ipRegStrictWithCIDR.test('192.168.1.10')).to.eql(true);
  });
});
