import { STORY_MAP_TEXT_CUES, UNIFIED_WORLD_EDGES, UNIFIED_WORLD_NODES } from '../../content/exploreMaps/worldGraph';
import type { ContentRegistry } from '../Registry';
import type { EventNode, GameState, LogEntry } from '../types';
import type { WorldMapNodeDef } from './worldMapTypes';

const byId = new Map(UNIFIED_WORLD_NODES.map(n => [n.id, n]));
const neighbors = new Map(UNIFIED_WORLD_NODES.map(n => [n.id, [] as string[]]));
for (const edge of UNIFIED_WORLD_EDGES) {
  neighbors.get(edge.from)?.push(edge.to);
  neighbors.get(edge.to)?.push(edge.from);
}

/** 读到真实地点的介绍后记住预览范围，物件的临时标注不写入地点记忆。 */
export function storyMapPreviewNode(entry: LogEntry, visibleChars: number): string | null {
  const cue = STORY_MAP_TEXT_CUES.get(entry.key);
  if (!cue || cue.landmark || !byId.has(cue.nodeId)) return null;
  const index = entry.text.indexOf(cue.afterText);
  if (index < 0 || visibleChars < index + cue.afterText.length) return null;
  return cue.nodeId;
}

/** 旧档仅从明确保存的阅读位置补回已读地点，不把提前排入日志的对白当作已读。 */
export function restoreStoryMapPreviews(state: GameState): void {
  if (state.revealedMapNodes !== undefined) return;
  state.revealedMapNodes = [];
  const progress = state.storyReading;
  if (!progress || progress.nodeId !== state.locationId) return;
  const cursor = state.log.findIndex(entry => entry.id === progress.entryId);
  if (cursor < 0) return;
  for (let i = 0; i <= cursor; i++) {
    const entry = state.log[i];
    const id = storyMapPreviewNode(entry, i === cursor ? progress.visibleChars : entry.text.length);
    if (id && !state.revealedMapNodes.includes(id)) state.revealedMapNodes.push(id);
  }
}

/** 固定剧情沿地图连线行进；演出、目的地预览和到访记录共用同一条路径。 */
export function findStoryMapPath(state: GameState, from: string, to: string): WorldMapNodeDef[] | null {
  const visible = (id: string) => {
    const n = byId.get(id);
    return !!n && (!n.requiresFlag || state.player.flags[n.requiresFlag] === true);
  };
  if (!visible(from) || !visible(to)) return null;
  const previous = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === to) break;
    for (const next of neighbors.get(id) ?? []) {
      if (previous.has(next) || !visible(next)) continue;
      previous.set(next, id);
      queue.push(next);
    }
  }
  if (!previous.has(to)) return null;
  const path: WorldMapNodeDef[] = [];
  let id: string | null = to;
  while (id) {
    path.push(byId.get(id)!);
    id = previous.get(id) ?? null;
  }
  return path.reverse();
}

/** 只记住途经地点；不进入这些地点，也不执行其剧情、奖励或设施交互。 */
export function rememberStoryMapTravel(state: GameState, from: EventNode, to: EventNode): void {
  const visible = (n: EventNode) => !n.hideWorldMap && (n.mapRegion || n.phase === 'world');
  if (!visible(from) || !visible(to) || (from.mapRegion ?? 'oran_campus') !== (to.mapRegion ?? 'oran_campus')) return;
  const path = findStoryMapPath(state, from.mapNodeId ?? from.id, to.mapNodeId ?? to.id);
  const visited = new Set(state.visitedNodes);
  for (const point of path ?? []) {
    if (visited.has(point.nodeId)) continue;
    visited.add(point.nodeId);
    state.visitedNodes.push(point.nodeId);
  }
}

/** 同版本旧档只补回两端均已到访的序章衔接；不连猜任意自由探索地点。 */
export function restoreStoryMapTravel(state: GameState, reg: ContentRegistry): void {
  const visited = new Set(state.visitedNodes);
  for (const id of visited) {
    const from = reg.nodes.tryGet(id);
    if (!from) continue;
    const targets = [
      from.naming?.nextNodeId,
      ...(from.world?.exits ?? []).map(exit => exit.targetNodeId),
      ...from.choices.flatMap(choice => [
        ...choice.effects,
        ...(choice.afterTextEffects ?? []),
        ...(choice.conditionalEffects ?? []).flatMap(group => group.effects),
      ]).flatMap(effect => effect.type === 'gotoNode' ? [effect.nodeId] : []),
    ];
    for (const targetId of targets) {
      if (!targetId || !visited.has(targetId)) continue;
      const to = reg.nodes.tryGet(targetId);
      if (to && (from.phase === 'prologue' || to.phase === 'prologue')) rememberStoryMapTravel(state, from, to);
    }
  }
}
