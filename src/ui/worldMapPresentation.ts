import type { WorldMapEdgeView, WorldMapEffect, WorldMapGraph, WorldMapNodeView, WorldMapViewBox } from '../core/systems/worldMap';

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function organicBlobPath(cx: number, cy: number, rx: number, ry: number, seedKey: string, points = 16): string {
  const s1 = hashSeed(`${seedKey}:a`) * Math.PI * 2;
  const s2 = hashSeed(`${seedKey}:b`) * Math.PI * 2;
  const s3 = hashSeed(`${seedKey}:c`) * Math.PI * 2;
  const s4 = hashSeed(`${seedKey}:d`) * Math.PI * 2;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const wobble =
      1
      + 0.16 * Math.sin(a * 3 + s1)
      + 0.11 * Math.cos(a * 5 - s2)
      + 0.065 * Math.sin(a * 7 + s3)
      + 0.045 * Math.cos(a * 2 + s4);
    pts.push({
      x: cx + Math.cos(a) * rx * wobble,
      y: cy + Math.sin(a) * ry * wobble,
    });
  }
  const mx0 = (pts[points - 1].x + pts[0].x) / 2;
  const my0 = (pts[points - 1].y + pts[0].y) / 2;
  let d = `M ${mx0.toFixed(1)} ${my0.toFixed(1)}`;
  for (let i = 0; i < points; i++) {
    const p = pts[i];
    const next = pts[(i + 1) % points];
    const mx = (p.x + next.x) / 2;
    const my = (p.y + next.y) / 2;
    d += ` Q ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  return `${d} Z`;
}

export function edgePath(e: WorldMapEdgeView): string {
  const start = `M ${e.x1} ${e.y1}`;
  const end = `${e.x2} ${e.y2}`;
  if (e.bendY) return `${start} Q ${(e.x1 + e.x2) / 2} ${(e.y1 + e.y2) / 2 + e.bendY} ${end}`;
  if (e.style === 'elbow') return `${start} L ${e.x1} ${e.y2} L ${end}`;
  return `${start} L ${end}`;
}

export function buildWarFogSvg(
  worldW: number,
  worldH: number,
  effect: WorldMapEffect,
  nodes: readonly WorldMapNodeView[],
  edges: readonly WorldMapEdgeView[],
  peekNodeId: string | null,
): { svg: string; foggedIds: Set<string> } {
  // 红雾（含爆发演出）接管整个雾层，不再叠加灰色战争迷雾或隐藏地点名。
  if (effect !== 'none') return { svg: '', foggedIds: new Set() };

  // 已恢复的地点由 safe 节点和道路逐处让开雾气，远处未恢复的地区继续保留。
  const neighborIds = new Set<string>();
  const activeNode = nodes.find((n) => n.isCurrent);
  if (activeNode) {
    for (const e of edges) {
      if (e.from === activeNode.id) neighborIds.add(e.to);
      else if (e.to === activeNode.id) neighborIds.add(e.from);
    }
  }
  const previewNodes = nodes.filter(n => n.revealed || n.id === peekNodeId);

  // 地点记忆与道路一起保留，避免离开后两个已到访地点之间又浮出一截雾。
  const knownIds = new Set(nodes.filter(n => n.visited || n.isCurrent).map(n => n.id));
  const holes = edges.filter((e) => e.safe || knownIds.has(e.from) && knownIds.has(e.to))
    .map((e) => `<path d="${edgePath(e)}" fill="none" stroke="black" stroke-width="140" />`);
  const revealedIds = new Set<string>();

  for (const n of nodes) {
    let r = 0;
    if (n.isCurrent) {
      r = 340;
    } else if (previewNodes.some(preview => preview.id === n.id)) {
      r = 380;
    } else if (previewNodes.some(preview => Math.hypot(n.x - preview.x, n.y - preview.y) <= 320)) {
      r = 250;
    } else if (n.safe || n.action === 'survey') {
      r = 255;
    } else if (n.action === 'travel' || n.choice || n.objective) {
      r = 185;
    } else if (n.visited) {
      r = 255;
    } else if (neighborIds.has(n.id)) {
      r = 215;
    } else if (n.group === 'town' && !n.id.startsWith('qinghe_')) {
      r = 260;
    }
    if (r <= 0) continue;
    revealedIds.add(n.id);
    holes.push(`<path fill="black" d="${organicBlobPath(n.x, n.y, r, r * 0.88, `${n.id}:fog`)}" />`);
  }

  const foggedIds = new Set<string>();
  for (const n of nodes) {
    const isPoplarTown = n.group === 'town' && !n.id.startsWith('qinghe_');
    if (
      !isPoplarTown &&
      !n.visited &&
      !revealedIds.has(n.id) &&
      !neighborIds.has(n.id) &&
      n.id !== peekNodeId &&
      !n.isCurrent
    ) {
      foggedIds.add(n.id);
    }
  }

  const pad = 900;
  const rx = -pad;
  const ry = -pad;
  const rw = worldW + pad * 2;
  const rh = worldH + pad * 2;

  // 世界坐标噪声形成疏密相连的雾气；探索区域从中挖空，不再用均匀色板或逐节点云团。
  const svg = `<defs class="wmap-fog-defs">
      <filter id="wmap-fog-soften" x="${rx}" y="${ry}" width="${rw}" height="${rh}" filterUnits="userSpaceOnUse">
        <feGaussianBlur stdDeviation="36" />
      </filter>
      <filter id="wmap-fog-texture" x="${rx}" y="${ry}" width="${rw}" height="${rh}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.0046 0.006" numOctaves="3" seed="29" />
        <feColorMatrix type="matrix" values="0 0 0 0 0.569  0 0 0 0 0.612  0 0 0 0 0.659  0.42 0 0 0 -0.1344" />
      </filter>
      <mask id="wmap-fog-m" maskUnits="userSpaceOnUse" x="${rx}" y="${ry}" width="${rw}" height="${rh}" style="mask-type: luminance">
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="white" />
        <g filter="url(#wmap-fog-soften)">${holes.join('')}</g>
      </mask>
    </defs>
    <g class="wmap-war-fog" mask="url(#wmap-fog-m)"><rect class="wmap-fog-field" x="${rx}" y="${ry}" width="${rw}" height="${rh}" filter="url(#wmap-fog-texture)" /></g>`;

  return { svg, foggedIds };
}

/** 剧情出口可能跨过多段路；入场或读档时同时框住当前位置和真正可操作的目的地。 */
export function storyMapViewBox(graph: WorldMapGraph): WorldMapViewBox | null {
  const destinations = graph.nodes.filter((n) => n.action === 'travel' || n.action === 'choice');
  const current = graph.nodes.find((n) => n.isCurrent);
  if (!current || destinations.length === 0) return null;
  const points = [current, ...destinations];
  const minX = Math.min(...points.map((n) => n.x));
  const maxX = Math.max(...points.map((n) => n.x));
  const minY = Math.min(...points.map((n) => n.y));
  const maxY = Math.max(...points.map((n) => n.y));
  const aspect = 820 / 400;
  const w = Math.min(graph.width, graph.height * aspect, Math.max(1260, maxX - minX + 600, (maxY - minY + 440) * aspect));
  const h = w / aspect;
  return {
    x: Math.max(0, Math.min(graph.width - w, (minX + maxX - w) / 2)),
    y: Math.max(0, Math.min(graph.height - h, (minY + maxY - h) / 2)),
    w, h,
  };
}
