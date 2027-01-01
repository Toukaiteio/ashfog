import { hasLampShelterAt } from '../corruption';
import {
  UNIFIED_WORLD_EDGES,
  UNIFIED_WORLD_HEIGHT,
  UNIFIED_WORLD_NODES,
  UNIFIED_WORLD_WIDTH,
  WORLD_FOCUS_BOXES,
} from '../../content/exploreMaps/worldGraph';
import type { GameEngine } from '../GameEngine';
import { evaluateCondition } from '../ConditionEvaluator';
import { getAccessibleItemCount } from '../itemRouting';
import { getNpcLocation } from '../npc/schedule';
import type { ContentRegistry } from '../Registry';
import type { EventNode, GameState } from '../types';
import { campusObjective, towerOpen } from './campus';
import { regionMetaById } from './config';
import { hasTrait } from './playerTraits';
import { roadThreat } from './roadRules';
import { surveyCandidates } from './practice';
import { findStoryMapPath } from './storyMapTravel';
import { homecomingMapAccess, homecomingObjective, isIntercityMapHop } from './homecoming';
import type {
  WorldMapEdgeView,
  WorldMapEffect,
  WorldMapGraph,
  WorldMapNodeDef,
  WorldMapNodeStatus,
  WorldMapNodeView,
  WorldMapRegionId,
} from './worldMapTypes';

export type {
  WorldMapAction,
  WorldMapDefinition,
  WorldMapEdgeView,
  WorldMapEffect,
  WorldMapGraph,
  WorldMapNodeDef,
  WorldMapNodeStatus,
  WorldMapNodeView,
  WorldMapRegionId,
  WorldMapViewBox,
} from './worldMapTypes';

export function resolveWorldMapId(node: EventNode): WorldMapRegionId {
  return node.mapRegion ?? 'oran_campus';
}

/** 觉醒后仍有一段 world 阶段的固定剧情，直到真正回寝才开放寻路。 */
export function isFreeWorldMap(state: GameState): boolean {
  return state.phase === 'world' && state.player.flags.prologue_completed === true;
}

function isCampusRestored(state: GameState, mapId: WorldMapRegionId): boolean {
  return mapId === 'oran_campus' && isFreeWorldMap(state) && state.player.flags.campus_restored === true;
}

export function resolveWorldMapEffect(state: GameState, node: EventNode, mapId: WorldMapRegionId): WorldMapEffect {
  if (mapId === 'poplar_town' && state.player.flags.homecoming_arrived) return state.player.flags.poplar_restored ? 'none' : 'ashfog';
  if ((node.id.startsWith('road_') || node.id.startsWith('oran_') && node.id !== 'oran_south_gate') && state.player.flags.homecoming_departed) return 'ashfog';
  if (node.id.startsWith('qinghe_') && state.player.flags.qinghe_arrived) return 'ashfog';
  if (isCampusRestored(state, mapId)) return 'none';
  if (node.mapEffect) return node.mapEffect;
  if (mapId === 'oran_campus' && state.player.flags.prologue_completed === true) return 'ashfog';
  return 'none';
}

export function canShowPersistentWorldMap(state: GameState, node: EventNode): boolean {
  if (node.hideWorldMap === true) return false;
  if (node.mapRegion) return true;
  if (state.phase === 'world') return true;
  return false;
}

function isNodeVisible(state: GameState, def: WorldMapNodeDef): boolean {
  if (!def.requiresFlag) return true;
  return state.player.flags[def.requiresFlag] === true;
}

function isOffCampus(def: WorldMapNodeDef): boolean {
  return def.group === 'town' || def.group === 'transit';
}

function missingRequiredItem(state: GameState, def: WorldMapNodeDef): string | null {
  const meta = def.regionId ? regionMetaById(def.regionId) : undefined;
  const reqItem = def.requiredItemId ?? meta?.requiredItemId;
  if (!reqItem) return null;
  return getAccessibleItemCount(state, reqItem) <= 0 ? reqItem : null;
}

function defByKey(visibleDefs: readonly WorldMapNodeDef[], key: string): WorldMapNodeDef | undefined {
  return visibleDefs.find(
    (d) => d.id === key || d.nodeId === key || (Boolean(d.regionId) && key === `region_${d.regionId}`),
  );
}

const adjacency = new Map<string, WorldMapNodeDef[]>(UNIFIED_WORLD_NODES.map((node) => [node.id, []]));
for (const edge of UNIFIED_WORLD_EDGES) {
  const from = UNIFIED_WORLD_NODES.find((node) => node.id === edge.from);
  const to = UNIFIED_WORLD_NODES.find((node) => node.id === edge.to);
  if (!from || !to) continue;
  adjacency.get(from.id)!.push(to);
  adjacency.get(to.id)!.push(from);
}

export function findWorldMapPath(
  state: GameState,
  fromNodeId: string,
  toMapIdOrNodeId: string,
  _mapId: WorldMapRegionId = 'oran_campus',
): WorldMapNodeDef[] | null {
  if (state.practice) return null;
  return searchPath(state, fromNodeId, toMapIdOrNodeId, false);
}

/** 只有已校验的剧情选项可以借用 304 的路线，普通寻路不会把它当成房间。 */
function searchPath(state: GameState, from: string, to: string, storyChoice: boolean): WorldMapNodeDef[] | null {
  const start = defByKey(UNIFIED_WORLD_NODES, from);
  const goal = defByKey(UNIFIED_WORLD_NODES, to);
  const freeWorld = isFreeWorldMap(state);
  const allowed = (node: WorldMapNodeDef): boolean => {
    if (!isNodeVisible(state, node) || (freeWorld && isOffCampus(node) && !homecomingMapAccess(state, node.id))) return false;
    if (node.id === 'magic_tower' && !towerOpen(state)) return false;
    if (node.id === 'dorm_304' && !storyChoice) return false;
    return node === start || !missingRequiredItem(state, node);
  };
  if (!start || !goal || !allowed(start) || !allowed(goal)) return null;
  const prev = new Map<WorldMapNodeDef, WorldMapNodeDef | null>([[start, null]]);
  const costs = new Map<WorldMapNodeDef, number>([[start, 0]]);
  const queue = [start];
  const settled = new Set<WorldMapNodeDef>();
  while (queue.length) {
    queue.sort((a, b) => costs.get(a)! - costs.get(b)!);
    const current = queue.shift()!;
    if (settled.has(current)) continue;
    settled.add(current);
    if (current === goal) break;
    for (const next of adjacency.get(current.id) ?? []) {
      if (freeWorld && isIntercityMapHop(current.id, next.id)) continue;
      if (settled.has(next) || !allowed(next)) continue;
      const minutes = estimatePathMinutes(state, [current, next]);
      // 未走过的道路只按一般风险估计，不泄漏未知巢穴。
      const risk = state.visitedNodes.includes(next.nodeId) ? roadThreat(state, next.nodeId) : next.nodeId.startsWith('road_') ? 0.7 : 0;
      const cost = costs.get(current)! + minutes * (state.roads?.mode === 'safe' ? 1 + risk * 3 : 1);
      if (cost >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next, cost);
      prev.set(next, current);
      queue.push(next);
    }
  }

  if (!prev.has(goal)) return null;
  const path: WorldMapNodeDef[] = [];
  let cursor: WorldMapNodeDef | null = goal;
  while (cursor) {
    path.push(cursor);
    cursor = prev.get(cursor) ?? null;
  }
  return path.reverse();
}

export function estimatePathMinutes(state: GameState, path: readonly WorldMapNodeDef[]): number {
  if (path.length <= 1) return 0;
  const savvy = hasTrait(state, 'route_savvy');
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const indoorHop = a.group === 'dorm' && b.group === 'dorm';
    const edge = UNIFIED_WORLD_EDGES.find(e => e.from === a.id && e.to === b.id || e.to === a.id && e.from === b.id);
    total += edge?.minutes !== undefined ? Math.max(1, Math.round(edge.minutes * (savvy ? 0.8 : 1))) : indoorHop ? (savvy ? 2 : 3) : (savvy ? 4 : 5);
  }
  return total;
}

function lockLabel(reg: ContentRegistry, reqItem: string): string {
  const itemName = reg.items.has(reqItem) ? reg.t(reg.items.get(reqItem).nameKey) : reqItem;
  return reg.t('ui.hud.loc_need_item', { name: itemName });
}

export function buildWorldMapGraph(engine: GameEngine, state: GameState = engine.store.getState()): WorldMapGraph {
  const reg = engine.reg;
  const currentNode = engine.currentNode();
  const mapId = resolveWorldMapId(currentNode);
  const effect = resolveWorldMapEffect(state, currentNode, mapId);
  const freeWorld = isFreeWorldMap(state);
  const canAct = !state.combat && !state.pendingChoiceText && !['moving', 'encounter', 'combat'].includes(state.journey?.status ?? '');
  const canChoose = canAct && !state.practice;
  const canNavigate = freeWorld && canChoose && !currentNode.mapChoicesOnly && engine.departureMode() !== 'blocked';
  const goal = freeWorld && !state.practice ? homecomingObjective(state) ?? campusObjective(state) : undefined;
  const survey = freeWorld && canAct && !currentNode.mapChoicesOnly && state.practice?.kind === 'survey'
    ? new Set(surveyCandidates(state.practice))
    : undefined;

  // 地图只提供选项的另一个入口，不把剧情落点注册成可自由通行的房间。
  const actions = new Map<string, NonNullable<WorldMapNodeView['choice']>>();
  if (canChoose && currentNode.choices.some((c) => c.mapAction)) {
    for (const { choice, enabled } of engine.choiceViews(currentNode)) {
      const binding = choice.mapAction;
      if (!enabled || !binding || actions.has(binding.nodeId)) continue;
      if (binding.condition && !evaluateCondition(binding.condition, { state, reg })) continue;
      const minutes = engine.getChoiceEffects(choice).reduce(
        (sum, e) => e.type === 'advanceTime' ? sum + e.minutes : sum, 0,
      );
      actions.set(binding.nodeId, { id: choice.id, label: reg.t(binding.labelKey), minutes });
    }
  }

  const exitByMapKey = new Map<string, string>();
  if (!freeWorld && canChoose && !currentNode.mapChoicesOnly) {
    for (const ex of engine.travelableExits(currentNode)) {
      if (!ex.targetNodeId) continue;
      const targetDef = reg.nodes.tryGet(ex.targetNodeId);
      const mapKey = targetDef?.mapNodeId ?? ex.targetNodeId;
      exitByMapKey.set(mapKey, ex.targetNodeId);
    }
  }

  const visibleDefs = UNIFIED_WORLD_NODES.filter((d) => isNodeVisible(state, d));
  const currentKey = currentNode.mapNodeId ?? currentNode.id;
  const startDef = defByKey(visibleDefs, currentKey);
  const partnersByMapId = new Map<string, WorldMapNodeView['partners']>();
  for (const npcId of Object.keys(state.partnerships?.partners ?? {}).sort()) {
    if (!state.npcs[npcId]) continue;
    const npc = reg.npcs.tryGet(npcId);
    const locationId = getNpcLocation(state, reg, npcId);
    if (!npc || !locationId) continue;
    // 家中卧室未作为独立地图节点开放，仍标在其所属的青河镇。
    const mapKey = reg.nodes.tryGet(locationId)?.mapNodeId
      ?? (locationId === 'noah_family_room' ? 'qinghe_town' : locationId);
    const def = defByKey(visibleDefs, mapKey);
    if (!def) continue;
    const partners = partnersByMapId.get(def.id) ?? [];
    partners.push({ npcId, name: npc.name });
    partnersByMapId.set(def.id, partners);
  }
  const visitedMapIds = new Set<string>();
  for (const vid of state.visitedNodes) {
    visitedMapIds.add(vid);
    const mapped = reg.nodes.tryGet(vid)?.mapNodeId;
    if (mapped) visitedMapIds.add(mapped);
  }

  const nodes: WorldMapNodeView[] = visibleDefs.map((def) => {
    const isCurrent = startDef?.id === def.id;
    const isRealNode = (!isOffCampus(def) || homecomingMapAccess(state, def.id)) && def.id !== 'dorm_304' && reg.nodes.has(def.nodeId);
    const intel = state.regionIntel?.[def.regionId ?? def.id];
    const hasIntel = intel?.intelLevel === 'visited';
    const exploration = hasIntel ? Math.max(0, Math.min(100, Math.round(intel?.exploration ?? 0))) : null;
    const visited = hasIntel || visitedMapIds.has(def.nodeId) || visitedMapIds.has(def.id) || isCurrent;
    const towerLocked = def.id === 'magic_tower' && !towerOpen(state);
    const binding = actions.get(def.id);
    const storyExitTarget = !towerLocked ? exitByMapKey.get(def.id) : undefined;
    const destination = canNavigate && isRealNode && !isCurrent && !!startDef;
    let path: WorldMapNodeDef[] | null = null;
    if (startDef && !isCurrent) {
      if (binding) path = freeWorld ? searchPath(state, startDef.id, def.id, true) : findStoryMapPath(state, startDef.id, def.id);
      else if (destination) path = findWorldMapPath(state, startDef.id, def.id, mapId);
    }
    const choice = path ? binding : undefined;
    let action: WorldMapNodeView['action'] = 'none';
    // 勘测只选择远处看到的地标（包括尚未开启的塔），没有路径，也不会入场。
    if (survey?.has(def.id) && isRealNode) action = 'survey';
    else if (choice) action = 'choice';
    else if (storyExitTarget) action = 'travel';
    else if (destination && path) action = 'pathfind';

    let lockReason: string | null = null;
    if (destination && !path) {
      const required = missingRequiredItem(state, def);
      lockReason = towerLocked ? reg.t('worldMap.tower_locked')
        : required ? lockLabel(reg, required) : reg.t('ui.hud.loc_locked');
    }
    const reachable = action !== 'none';
    const status: WorldMapNodeStatus = isCurrent ? 'current'
      : reachable ? 'reachable'
      : lockReason ? 'locked'
      : visited ? 'visited'
      : canNavigate && isRealNode ? 'unexplored' : 'story';

    return {
      id: def.id,
      nodeId: storyExitTarget ?? def.nodeId,
      regionId: def.regionId,
      label: def.label,
      group: def.group,
      x: def.x,
      y: def.y,
      labelPos: def.labelPos,
      status,
      action,
      choice,
      objective: goal?.mapNodeId === def.id ? goal.title : undefined,
      partners: partnersByMapId.get(def.id) ?? [],
      // 青河节点代表整镇；河边街局部庇护不等于全镇驱雾。
      safe: def.id !== 'qinghe_town' && hasLampShelterAt(state, def.nodeId),
      exploration,
      lockReason,
      pathIds: path?.map((p) => p.id) ?? [],
      travelMinutes: path && action === 'pathfind' ? estimatePathMinutes(state, path) : 0,
      isCurrent,
      visited,
      revealed: state.revealedMapNodes?.includes(def.id) ?? false,
      reachable,
    };
  });

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edges: WorldMapEdgeView[] = [];
  for (const e of UNIFIED_WORLD_EDGES) {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) continue;
    const locked = a.status === 'locked' || b.status === 'locked';
    const active = !locked && (a.isCurrent || b.isCurrent);
    const dashed = e.tier === 'secret' || locked || (a.status === 'unexplored' && b.status === 'unexplored');
    edges.push({
      from: a.id,
      to: b.id,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      tier: e.tier,
      style: e.style ?? 'straight',
      active,
      dashed,
      safe: a.safe && b.safe && !locked,
      bendY: freeWorld && a.id === 'central_plaza' && b.id === 'dorm_outskirts' ? 140 : undefined,
    });
  }

  return {
    mapId,
    effect,
    campusRestored: isCampusRestored(state, mapId),
    width: UNIFIED_WORLD_WIDTH,
    height: UNIFIED_WORLD_HEIGHT,
    focusBox: WORLD_FOCUS_BOXES[mapId],
    nodes,
    edges,
  };
}
