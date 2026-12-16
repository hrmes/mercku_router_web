/**
 *
 *
 * 绘制拓扑图部分
 *
 *
 *
 */
// unkonwn router
import picDefaultGateway from 'base/assets/images/topo/ic_router_gw.png';
import picDefaultGood from 'base/assets/images/topo/ic_router_normal.png';
import picDefaultBad from 'base/assets/images/topo/ic_router_bad.png';
import picDefaultOffline from 'base/assets/images/topo/ic_router_offline.png';
// M6
import picM6Gateway from 'base/assets/images/topo/ic_m6_gw.png';
import picM6Good from 'base/assets/images/topo/ic_m6_normal.png';
import picM6Bad from 'base/assets/images/topo/ic_m6_bad.png';
import picM6Offline from 'base/assets/images/topo/ic_m6_offline.png';
// M6a
import picM6aGateway from 'base/assets/images/topo/ic_m6a_gw.png';
import picM6aGood from 'base/assets/images/topo/ic_m6a_normal.png';
import picM6aBad from 'base/assets/images/topo/ic_m6a_bad.png';
import picM6aOffline from 'base/assets/images/topo/ic_m6a_offline.png';
import picM6aPlusGateway from 'base/assets/images/topo/ic_m6a_plus_gw.png';
import picM6aPlusGood from 'base/assets/images/topo/ic_m6a_plus_normal.png';
import picM6aPlusBad from 'base/assets/images/topo/ic_m6a_plus_bad.png';
import picM6aPlusOffline from 'base/assets/images/topo/ic_m6a_plus_offline.png';
import picM6cGateway from 'base/assets/images/topo/ic_m6c_gw.png';
import picM6cGood from 'base/assets/images/topo/ic_m6c_normal.png';
import picM6cBad from 'base/assets/images/topo/ic_m6c_bad.png';
import picM6cOffline from 'base/assets/images/topo/ic_m6c_offline.png';
// M6s
import picM6sGateway from 'base/assets/images/topo/ic_m6s_gw_green.png';
import picM6sGood from 'base/assets/images/topo/ic_m6s_normal.png';
import picM6sBad from 'base/assets/images/topo/ic_m6s_bad.png';
import picM6sOffline from 'base/assets/images/topo/ic_m6s_offline.png';
import picM6sSFPGateway from 'base/assets/images/topo/ic_m6s_sfp_gw_green.png';
import picM6sSFPGood from 'base/assets/images/topo/ic_m6s_sfp_normal.png';
import picM6sSFPBad from 'base/assets/images/topo/ic_m6s_sfp_bad.png';
import picM6sSFPOffline from 'base/assets/images/topo/ic_m6s_sfp_offline.png';
// M6s Nano
import picNanoGateway from 'base/assets/images/topo/ic_nano_gw_green.png';
import picNanoGood from 'base/assets/images/topo/ic_nano_normal.png';
import picNanoBad from 'base/assets/images/topo/ic_nano_bad.png';
import picNanoOffline from 'base/assets/images/topo/ic_nano_offline.png';
// M6s PoE
import picM6sPOEGateway from 'base/assets/images/topo/ic_m6s_poe_gw_green.png';
import picM6sPOEGood from 'base/assets/images/topo/ic_m6s_poe_normal.png';
import picM6sPOEBad from 'base/assets/images/topo/ic_m6s_poe_bad.png';
import picM6sPOEOffline from 'base/assets/images/topo/ic_m6s_poe_offline.png';

import {
  Color,
  Bands,
  RouterSnAB2Model,
  RouterStatus,
  RouterHasModelDistinctionMap
} from 'base/util/constant';

const picModelColorMap = {
  [RouterSnAB2Model.M6]: {
    gw: picM6Gateway,
    [Color.good]: picM6Good,
    [Color.bad]: picM6Bad,
    [Color.offline]: picM6Offline
  },
  [RouterSnAB2Model.M6a]: {
    [RouterHasModelDistinctionMap.M6a]: {
      gw: picM6aGateway,
      [Color.good]: picM6aGood,
      [Color.bad]: picM6aBad,
      [Color.offline]: picM6aOffline
    },
    [RouterHasModelDistinctionMap.M6a_Plus]: {
      gw: picM6aPlusGateway,
      [Color.good]: picM6aPlusGood,
      [Color.bad]: picM6aPlusBad,
      [Color.offline]: picM6aPlusOffline
    },
    [RouterHasModelDistinctionMap.M6c]: {
      gw: picM6cGateway,
      [Color.good]: picM6cGood,
      [Color.bad]: picM6cBad,
      [Color.offline]: picM6cOffline
    }
  },
  [RouterSnAB2Model.M6s]: {
    [RouterHasModelDistinctionMap.M6s]: {
      gw: picM6sGateway,
      [Color.good]: picM6sGood,
      [Color.bad]: picM6sBad,
      [Color.offline]: picM6sOffline
    },
    [RouterHasModelDistinctionMap.M6s_SFP]: {
      gw: picM6sSFPGateway,
      [Color.good]: picM6sSFPGood,
      [Color.bad]: picM6sSFPBad,
      [Color.offline]: picM6sSFPOffline
    },
    [RouterHasModelDistinctionMap.M6s_R4]: {
      gw: picM6sGateway,
      [Color.good]: picM6sGood,
      [Color.bad]: picM6sBad,
      [Color.offline]: picM6sOffline
    }
  },
  [RouterSnAB2Model.M6s_Nano]: {
    gw: picNanoGateway,
    [Color.good]: picNanoGood,
    [Color.bad]: picNanoBad,
    [Color.offline]: picNanoOffline
  },
  [RouterSnAB2Model.M6s_PoE_pp]: {
    gw: picM6sPOEGateway,
    [Color.good]: picM6sPOEGood,
    [Color.bad]: picM6sPOEBad,
    [Color.offline]: picM6sPOEOffline
  },
  // GA630 复用 M6s 图片
  [RouterSnAB2Model.GA630]: {
    [RouterHasModelDistinctionMap.GA630]: {
      gw: picM6sGateway,
      [Color.good]: picM6sGood,
      [Color.bad]: picM6sBad,
      [Color.offline]: picM6sOffline
    }
  },
  default: {
    gw: picDefaultGateway,
    [Color.good]: picDefaultGood,
    [Color.bad]: picDefaultBad,
    [Color.offline]: picDefaultOffline
  }
};

const validBackhaulTypes = new Set(['wireless_2g', 'wireless_5g', Bands.wired, 'unknown']);
const wiredRssi = 5555;
const isValidSn = sn => typeof sn === 'string' && /^\d{15}$/.test(sn);
const isValidRssi = rssi => Number.isInteger(rssi) && rssi >= -127 && rssi <= -1;

function collectLinks(routers) {
  const observations = [];
  routers.forEach((router, sn) => {
    const neighbors = Array.isArray(router.neighbors) ? router.neighbors : [];
    neighbors.forEach(neighbor => {
      if (!isValidSn(neighbor?.sn) || neighbor.sn === sn ||
          !routers.has(neighbor.sn) || !validBackhaulTypes.has(neighbor.backhaul_type)) {
        return;
      }
      const { sn: peer, rssi, backhaul_type: type } = neighbor;
      const [source, target] = sn < peer ? [sn, peer] : [peer, sn];
      observations.push({ source, target, type, rssi });
    });
  });

  const pairs = new Map();
  observations.forEach(({ source, target, type, rssi }) => {
    const key = source + target; // Both SNs have fixed length.
    if (!pairs.has(key)) {
      pairs.set(key, { source, target, types: new Set(), rssi: -Infinity, legacyWired: false });
    }
    const pair = pairs.get(key);
    if (type !== 'unknown') pair.types.add(type);
    if (type !== Bands.wired && isValidRssi(rssi)) pair.rssi = Math.max(pair.rssi, rssi);
    if ((type === 'unknown' || type === Bands.wired) && rssi === wiredRssi) pair.legacyWired = true;
  });

  return Array.from(pairs.values(), ({ source, target, types, rssi, legacyWired }) => {
    // Explicit media take precedence over the legacy sentinel. Conflicts stay unknown.
    const [type] = types;
    const wired = types.size === 0 ? legacyWired : types.size === 1 && type === Bands.wired;
    const link = { source, target, wired, color: Color.unknown };
    if (wired) {
      link.color = Color.good;
      if (legacyWired) link.rssi = wiredRssi;
    } else if (types.size === 1 && rssi !== -Infinity) {
      link.color = rssi >= -65 ? Color.good : Color.bad;
      link.rssi = rssi;
    }
    return link;
  });
}

function reachable(adjacency, gateway, allows) {
  const visited = new Set();
  if (gateway) {
    const pending = [gateway.sn];
    visited.add(gateway.sn);
    while (pending.length) {
      const sn = pending.pop();
      adjacency.get(sn).forEach(({ target, color }) => {
        if (!visited.has(target) && allows(color)) {
          visited.add(target);
          pending.push(target);
        }
      });
    }
  }
  return visited;
}

function genNode(node, color, symbolSize) {
  const modelId = (node.model && node.model.id) || node.sn.slice(0, 2);
  const version = node.sn.charAt(9);
  const model = picModelColorMap[modelId]?.[version] || picModelColorMap[modelId];
  const image = color === Color.unknown
    ? picDefaultOffline
    : model?.[node.is_gw ? 'gw' : color] || picModelColorMap.default[node.is_gw ? 'gw' : color];
  return {
    name: node.sn + (node.name || node.sn), // ECharts requires unique node names.
    originName: node.name || node.sn,
    sn: node.sn,
    isGateway: node.is_gw,
    stationsCount: node.stations?.length || 0,
    itemStyle: { color },
    symbol: `image://${image}`,
    symbolSize
  };
}

function genData(array, fullLine = false) {
  const routers = new Map();
  const offline = [];
  const input = Array.isArray(array) ? array : [];
  input.forEach(router => {
    if (!isValidSn(router?.sn)) return;
    if (!router.is_gw && [RouterStatus.offline, RouterStatus.installing].includes(router.status)) {
      offline.push(router);
    } else {
      routers.set(router.sn, router);
    }
  });
  const gateway = Array.from(routers.values()).find(router => router.is_gw);
  const links = collectLinks(routers);
  const adjacency = new Map(Array.from(routers.keys(), sn => [sn, []]));
  links.forEach(({ source, target, color }) => {
    adjacency.get(source).push({ target, color });
    adjacency.get(target).push({ target: source, color });
  });

  const good = reachable(adjacency, gateway, color => color === Color.good);
  const withoutWeak = reachable(adjacency, gateway, color => color !== Color.bad);
  const connected = reachable(adjacency, gateway, () => true);
  const size = routers.size + offline.length >= 8 ? 50 : 70;
  const byColor = { [Color.good]: [], [Color.bad]: [], [Color.unknown]: [] };
  const onlineNodes = new Map();
  routers.forEach((router, sn) => {
    let color = Color.unknown;
    if (good.has(sn)) color = Color.good;
    else if (connected.has(sn) && !withoutWeak.has(sn)) color = Color.bad;
    const node = genNode(router, color, router === gateway ? size + 20 : size);
    onlineNodes.set(sn, node);
    if (router !== gateway) byColor[color].push(node);
  });

  const nodes = [
    ...(gateway ? [onlineNodes.get(gateway.sn)] : []),
    ...byColor[Color.good],
    ...byColor[Color.bad],
    ...byColor[Color.unknown],
    ...offline.map(router => genNode(router, Color.offline, size))
  ];

  const lines = [];
  links.forEach(({ source, target, color, rssi, wired }) => {
    if (!fullLine && color === Color.bad && good.has(source) && good.has(target)) return;
    lines.push({
      source: onlineNodes.get(source).name,
      target: onlineNodes.get(target).name,
      ...(rssi === undefined ? {} : { rssi }),
      lineStyle: { color, type: wired ? 'solid' : 'dotted' }
    });
  });

  return { nodes, lines };
}

export default genData;
