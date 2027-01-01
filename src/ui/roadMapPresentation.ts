import type { WorldMapGraph, WorldMapViewBox } from '../core/systems/worldMap';

/** 道路镜头包含当前落脚点及相邻岔路，避免人物贴着校园镜头边缘行走。 */
export function roadViewBox(graph: WorldMapGraph): WorldMapViewBox | null {
  const current = graph.nodes.find(n => n.isCurrent);
  if (!current || !(current.group === 'transit' && (current.nodeId.startsWith('road_') || current.nodeId.startsWith('oran_')) || current.id === 'south_gate')) return null;
  const neighborIds = new Set(graph.edges.flatMap(e => e.from === current.id ? [e.to] : e.to === current.id ? [e.from] : []));
  const nearby = graph.nodes.filter(n => n === current || neighborIds.has(n.id) && n.group !== 'town');
  const minX = Math.min(...nearby.map(n => n.x)), maxX = Math.max(...nearby.map(n => n.x));
  const minY = Math.min(...nearby.map(n => n.y)), maxY = Math.max(...nearby.map(n => n.y));
  const w = Math.max(1200, maxX - minX + 400, (maxY - minY + 240) * 2.05), h = w / 2.05;
  return { x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h };
}

/** 地形只辅助辨认道路，不参与寻路；避免把所有地点都画成孤立圆点。 */
export function roadTerrainSvg(graph: WorldMapGraph, visible: boolean): string {
  if (!visible || graph.mapId !== 'oran_campus') return '';
  return `<g class="road-terrain" aria-hidden="true">
    <path class="road-river" d="M 1680 1710 C 1920 1660 2100 1830 2330 1830 S 2660 1810 2830 1910" />
    <path class="road-river-bank" d="M 1690 1670 C 1930 1620 2110 1790 2330 1790 S 2670 1770 2850 1870" />
    <path class="road-building" d="M 2670 990 L 2930 990 L 2930 1130 L 2810 1130 L 2810 1200 L 2670 1200 Z" />
    <path class="road-building" d="M 2935 765 L 3070 765 L 3070 915 L 2935 915 Z" />
    <path class="road-building" d="M 2730 1560 L 2890 1560 L 2890 1680 L 2730 1680 Z" />
    <path class="road-wall" d="M 2160 1110 L 2160 1200 M 2160 1230 L 2160 1290 M 2160 1200 L 2180 1210 L 2145 1220 L 2160 1230" />
    <path class="road-building" d="M 2430 1210 L 2630 1210 L 2630 1270 L 2430 1270 Z" />
    <text x="2700" y="960">工坊支线</text><text x="2390" y="1900">河渠绕行道</text>
  </g>`;
}
