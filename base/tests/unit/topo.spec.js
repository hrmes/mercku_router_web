import { expect } from 'chai';
import genData from 'base/util/topo';
import { Color } from 'base/util/constant';

const controllerSn = '060000000000844';
const agentSn = '080000000001045';
const relaySn = '080000000000002';
const otherSn = '080000000000003';
const missingSn = '080000000000004';
const unknownColor = '#858585';

function neighbor(sn, rssi, backhaulType = 'wireless_5g') {
  const link = { sn, backhaul_type: backhaulType };
  if (rssi !== undefined) link.rssi = rssi;
  return link;
}

function router(sn, neighbors, status = 'online') {
  return { sn, name: sn, is_gw: sn === controllerSn, neighbors, status };
}

function quality(data, sn) {
  return data.nodes.find(node => node.sn === sn).itemStyle.color;
}

function linkBetween(data, a, b) {
  return data.lines.find(({ source, target }) => (
    (source.startsWith(a) && target.startsWith(b)) ||
    (source.startsWith(b) && target.startsWith(a))
  ));
}

describe('topo data generator', () => {
  it('retains the 0844/1045 wireless relationship with both RSSI fields absent', () => {
    // Minimized and de-identified from the mesh.node.get shape in Plan §1.
    const apiResult = JSON.parse(JSON.stringify([
      router(controllerSn, [neighbor(agentSn)]),
      { ...router(agentSn, [neighbor(controllerSn)]), channel: {} },
      router(relaySn, [], 'offline'),
      router(otherSn, [], 'offline')
    ]));
    const before = JSON.stringify(apiResult);
    const errors = [];
    const originalError = console.error;
    console.error = (...args) => errors.push(args);
    let data;
    try {
      data = genData(apiResult);
    } finally {
      console.error = originalError;
    }
    expect(errors).to.deep.equal([]);
    expect(data.nodes).to.have.length(4);
    expect(data.lines).to.have.length(1);
    expect(data.lines[0].lineStyle).to.deep.equal({ color: unknownColor, type: 'dotted' });
    expect(data.lines[0]).not.to.have.property('rssi');
    expect(quality(data, controllerSn)).to.equal(Color.good);
    expect(quality(data, agentSn)).to.equal(unknownColor);
    expect(quality(data, relaySn)).to.equal(Color.offline);
    expect(quality(data, otherSn)).to.equal(Color.offline);
    expect(data.nodes.find(node => node.sn === agentSn).symbol)
      .not.to.equal(data.nodes.find(node => node.sn === relaySn).symbol);
    expect(JSON.stringify(apiResult)).to.equal(before);
  });

  it('uses the better valid directional value independent of direction and input order', () => {
    [
      [-65, undefined, -65],
      [undefined, -65, -65],
      [-77, -64, -64],
      [-64, -77, -64],
      [-66, undefined, -66],
      [-127, undefined, -127],
      [-1, undefined, -1]
    ].forEach(([incoming, outgoing, expected]) => {
      const a = router(controllerSn, [neighbor(agentSn, incoming)]);
      const b = router(agentSn, [neighbor(controllerSn, outgoing)]);
      [[a, b], [b, a]].forEach(list => {
        const before = list.slice();
        const data = genData(list);
        const color = expected >= -65 ? Color.good : Color.bad;
        expect(data.lines).to.have.length(1);
        expect(data.lines[0]).to.include({ rssi: expected });
        expect(data.lines[0].lineStyle).to.deep.equal({ color, type: 'dotted' });
        expect(quality(data, agentSn)).to.equal(color);
        expect(list).to.deep.equal(before);
      });
    });
  });

  it('keeps invalid WLAN samples out of the RSSI and medium decisions', () => {
    [null, 0, 5555, -128, -64.5, '-54', NaN, Infinity, 1].forEach(rssi => {
      const a = router(controllerSn, [neighbor(agentSn, rssi)]);
      const b = router(agentSn, []);
      const data = genData([a, b]);
      expect(data.lines).to.have.length(1);
      expect(data.lines[0].lineStyle).to.deep.equal({ color: unknownColor, type: 'dotted' });
      expect(data.lines[0]).not.to.have.property('rssi');
      expect(genData([a, router(agentSn, [neighbor(controllerSn, -70)])]).lines[0])
        .to.include({ rssi: -70 });
    });
  });

  it('keeps explicit and legacy wired links good and solid', () => {
    [neighbor(agentSn, undefined, 'wired'), neighbor(agentSn, 5555, 'wired'),
      neighbor(agentSn, 5555, 'unknown')].forEach(link => {
      const data = genData([router(controllerSn, [link]), router(agentSn)]);
      expect(data.lines).to.have.length(1);
      expect(data.lines[0].lineStyle).to.deep.equal({ color: Color.good, type: 'solid' });
      expect(quality(data, agentSn)).to.equal(Color.good);
    });
  });

  it('preserves unknown media and shows incompatible explicit media as unknown', () => {
    [
      [neighbor(agentSn, -55, 'unknown'), []],
      [neighbor(agentSn, -55), [neighbor(controllerSn, 5555, 'wired')]],
      [neighbor(agentSn, -55), [neighbor(controllerSn, -48, 'wireless_2g')]]
    ].forEach(([link, reverse]) => {
      const a = router(controllerSn, [link]);
      const b = router(agentSn, reverse);
      expect(genData([a, b]).lines).to.deep.equal(genData([b, a]).lines);
      const data = genData([a, b]);
      expect(data.lines).to.have.length(1);
      expect(data.lines[0].lineStyle).to.deep.equal({ color: unknownColor, type: 'dotted' });
      expect(data.lines[0]).not.to.have.property('rssi');
    });
    const data = genData([
      router(controllerSn, [neighbor(agentSn, undefined, 'unknown')]),
      router(agentSn, [neighbor(controllerSn, -54)])
    ]);
    expect(data.lines[0]).to.include({ rssi: -54 });
  });

  it('handles partial arrays, duplicate observations, self loops and missing targets', () => {
    const a = router(controllerSn, [
      null, {}, neighbor('short', -52), neighbor(agentSn, -40, 'invalid'),
      neighbor(controllerSn, -52), neighbor(missingSn, -52),
      neighbor(agentSn, -81), neighbor(agentSn, -52)
    ]);
    const b = router(agentSn, 'partial');
    expect(genData([null, {}, a, b]).lines[0]).to.include({ rssi: -52 });
    expect(genData([a, b]).lines).to.have.length(1);
    [null, [], undefined, [null, {}]].forEach(value => {
      expect(genData(value)).to.deep.equal({ nodes: [], lines: [] });
    });
  });

  it('keeps isolated online nodes unknown and offline or installing nodes offline', () => {
    const data = genData([
      router(controllerSn, [neighbor(relaySn, -55)]),
      router(agentSn),
      router(relaySn, [neighbor(agentSn, -55)], 'offline'),
      router(otherSn, [], 'installing')
    ]);
    expect(data.lines).to.deep.equal([]);
    expect(quality(data, agentSn)).to.equal(unknownColor);
    expect(quality(data, relaySn)).to.equal(Color.offline);
    expect(quality(data, otherSn)).to.equal(Color.offline);
    expect(quality(genData([router(agentSn)]), agentSn)).to.equal(unknownColor);
  });

  it('prefers a fully good path to an earlier weak or unknown edge, including in a cycle', () => {
    const a = router(controllerSn, [neighbor(agentSn, -79), neighbor(relaySn, -51)]);
    const b = router(agentSn, [neighbor(relaySn, -55)]);
    const c = router(relaySn, [neighbor(otherSn)]);
    const d = router(otherSn, [neighbor(agentSn, -59)]);
    [[a, b, c, d], [d, c, b, a]].forEach(list => {
      const data = genData(list);
      [agentSn, relaySn, otherSn].forEach(sn => expect(quality(data, sn)).to.equal(Color.good));
      expect(linkBetween(data, agentSn, controllerSn)).to.equal(undefined);
      const full = genData(list, true);
      expect(linkBetween(full, agentSn, controllerSn).lineStyle.color).to.equal(Color.bad);
      expect(data.lines).to.have.length(4);
      expect(full.lines).to.have.length(5);
    });
  });

  it('prefers a path with unknown but no weak edge to a weak path', () => {
    const data = genData([
      router(controllerSn, [neighbor(agentSn, -79), neighbor(relaySn)]),
      router(agentSn, [neighbor(relaySn, -61), neighbor(otherSn, -76)]),
      router(relaySn, []),
      router(otherSn, [])
    ]);
    expect(quality(data, agentSn)).to.equal(unknownColor);
    expect(quality(data, relaySn)).to.equal(unknownColor);
    expect(quality(data, otherSn)).to.equal(Color.bad);
    expect(linkBetween(data, controllerSn, relaySn).lineStyle.color).to.equal(unknownColor);
    expect(linkBetween(data, agentSn, relaySn).lineStyle.color).to.equal(Color.good);
    expect(linkBetween(data, agentSn, otherSn).lineStyle.color).to.equal(Color.bad);
  });
});
