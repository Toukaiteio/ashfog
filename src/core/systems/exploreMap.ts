import { getRegionMapConfig, getRegionMapProfile } from '../../content/exploreMaps';
import type { GameState } from '../types';
import { cardById, hasTrait, type ExploreDeckStateV2 } from './deckEngineV2';
import type {
  ExploreMapEdgeView,
  ExploreMapGraph,
  ExploreMapNodeKind,
  ExploreMapNodeStatus,
  ExploreMapNodeView,
  MapEdgeDef,
  MapNodeRef,
} from './exploreMapTypes';

export type {
  ExploreMapEdgeView,
  ExploreMapGraph,
  ExploreMapNodeKind,
  ExploreMapNodeStatus,
  ExploreMapNodeView,
  LabelPlacement,
  LayoutArchetype,
  MapLayoutProfile,
  RegionMapConfig,
} from './exploreMapTypes';

export function resolveMapNodeIds(deck: ExploreDeckStateV2): string[] {
  const profile = getRegionMapProfile(deck.regionId);
  const liveIds = new Set<string>();
  const orderedFallback: string[] = [];

  for (const id of deck.visitedCards ?? []) {
    if (!liveIds.has(id)) {
      liveIds.add(id);
      orderedFallback.push(id);
    }
  }
  if (deck.currentCardId && !liveIds.has(deck.currentCardId)) {
    liveIds.add(deck.currentCardId);
    orderedFallback.push(deck.currentCardId);
  }
  for (const id of deck.queue) {
    if (!liveIds.has(id)) {
      liveIds.add(id);
      orderedFallback.push(id);
    }
  }

  const out: string[] = [];
  const added = new Set<string>();
  for (const id of deck.mapNodeIds ?? []) {
    if (liveIds.has(id) && !added.has(id)) {
      added.add(id);
      out.push(id);
    }
  }
  for (const id of orderedFallback) {
    if (!added.has(id)) {
      added.add(id);
      out.push(id);
    }
  }
  return out.slice(0, profile.slots.length);
}

export function getActiveMapEdges(nodeCount: number, regionId = 'dorm_outskirts'): readonly MapEdgeDef[] {
  const profile = getRegionMapProfile(regionId);
  const edges = profile.edges.filter((e) => e.from < nodeCount && e.to < nodeCount);
  const connected = new Set<number>([0]);
  let changed = true;

  while (changed) {
    changed = false;
    for (const e of edges) {
      if (connected.has(e.from) && !connected.has(e.to)) {
        connected.add(e.to);
        changed = true;
      } else if (connected.has(e.to) && !connected.has(e.from)) {
        connected.add(e.from);
        changed = true;
      }
    }
  }

  const patched = [...edges];
  for (let i = 1; i < nodeCount; i++) {
    if (!connected.has(i)) {
      patched.push({ from: i - 1, to: i, style: 'straight', tier: 'secondary' });
      connected.add(i);
    }
  }
  return patched;
}

export function getAdjacentMapCardIds(nodeIds: readonly string[], cardId: string, regionId = 'dorm_outskirts'): string[] {
  const idx = nodeIds.indexOf(cardId);
  if (idx < 0) return [];
  const out: string[] = [];
  for (const e of getActiveMapEdges(nodeIds.length, regionId)) {
    if (e.from === idx) out.push(nodeIds[e.to]);
    else if (e.to === idx) out.push(nodeIds[e.from]);
  }
  return out;
}

function resolveNodeKind(cardKind: string | undefined, isRevealed: boolean): ExploreMapNodeKind {
  if (!isRevealed) return 'unknown';
  if (cardKind === 'landmark' || cardKind === 'encounter' || cardKind === 'anomaly') return cardKind;
  return 'event';
}

export function buildExploreMapGraph(state: GameState, deck: ExploreDeckStateV2): ExploreMapGraph {
  const config = getRegionMapConfig(deck.regionId);
  const profile = getRegionMapProfile(deck.regionId);
  const nodeIds = resolveMapNodeIds(deck);
  const visitedSet = new Set(deck.visitedCards ?? []);
  const revealedSet = new Set(deck.revealedCards ?? []);

  if (deck.currentCardId) revealedSet.add(deck.currentCardId);
  if (deck.ahead?.cardId) revealedSet.add(deck.ahead.cardId);

  const exploration = state.regionIntel[deck.regionId]?.exploration ?? 0;
  const edgesRaw = getActiveMapEdges(nodeIds.length, deck.regionId);
  const pendingSet = new Set(deck.queue);
  if (deck.currentCardId) pendingSet.add(deck.currentCardId);

  if (exploration >= 50 || hasTrait(state, 'high_watch')) {
    for (const e of edgesRaw) {
      const a = nodeIds[e.from];
      const b = nodeIds[e.to];
      if (visitedSet.has(a) || a === deck.currentCardId) revealedSet.add(b);
      if (visitedSet.has(b) || b === deck.currentCardId) revealedSet.add(a);
    }
  }

  const reachableIds = new Set<string>();
  for (const e of edgesRaw) {
    const a = nodeIds[e.from];
    const b = nodeIds[e.to];
    if (a === deck.currentCardId || visitedSet.has(a)) {
      if (pendingSet.has(b)) reachableIds.add(b);
    }
    if (b === deck.currentCardId || visitedSet.has(b)) {
      if (pendingSet.has(a)) reachableIds.add(a);
    }
  }
  if (reachableIds.size === 0 && deck.queue.length > 0) {
    for (const id of deck.queue) reachableIds.add(id);
  }
  if (deck.currentCardId && nodeIds.includes(deck.currentCardId)) {
    reachableIds.add(deck.currentCardId);
  }

  const primaryNodes: ExploreMapNodeView[] = nodeIds.map((cardId, slotIndex) => {
    const slot = profile.slots[slotIndex];
    const isCurrent = cardId === deck.currentCardId && !deck.resultText;
    const isVisited = visitedSet.has(cardId) || (cardId === deck.currentCardId && Boolean(deck.resultText));
    const isRevealed = isVisited || isCurrent || revealedSet.has(cardId);
    const card = cardById(cardId);

    const status: ExploreMapNodeStatus = isVisited
      ? 'visited'
      : isCurrent
        ? 'current'
        : isRevealed
          ? 'available'
          : 'unknown';

    return {
      cardId,
      slotIndex,
      x: slot.x,
      y: slot.y,
      col: slot.col,
      row: slot.row,
      status,
      label: isRevealed ? (card?.title ?? cardId) : '未知区域',
      kind: resolveNodeKind(card?.kind, isRevealed),
      labelPos: slot.labelPos,
      reachable: !isVisited && reachableIds.has(cardId),
      interactive: true,
      isCurrent,
    };
  });

  const ambientNodes: ExploreMapNodeView[] = profile.ambientSlots.map((slot, idx) => ({
    cardId: `__amb_${idx}`,
    slotIndex: primaryNodes.length + idx,
    x: slot.x,
    y: slot.y,
    col: -1,
    row: -1,
    status: slot.kind === 'passage' ? 'exit_ref' : 'landmark_ref',
    label: config.ambientLabels[idx] ?? '侧径',
    kind: slot.kind,
    labelPos: slot.labelPos,
    reachable: false,
    interactive: false,
    isCurrent: false,
  }));

  const primaryEdges: ExploreMapEdgeView[] = edgesRaw.map((e) => {
    const fromNode = primaryNodes[e.from];
    const toNode = primaryNodes[e.to];
    return {
      from: fromNode.cardId,
      to: toNode.cardId,
      x1: fromNode.x,
      y1: fromNode.y,
      x2: toNode.x,
      y2: toNode.y,
      dashed: fromNode.status === 'unknown' || toNode.status === 'unknown',
      traversed: fromNode.status === 'visited' && (toNode.status === 'visited' || toNode.isCurrent),
      tier: e.tier ?? 'primary',
      style: e.style,
    };
  });

  const resolveRef = (ref: MapNodeRef): ExploreMapNodeView | undefined =>
    ref.kind === 'slot' ? primaryNodes[ref.index] : ambientNodes[ref.index];

  const ambientEdges: ExploreMapEdgeView[] = [];
  for (const e of profile.ambientEdges) {
    const a = resolveRef(e.from);
    const b = resolveRef(e.to);
    if (!a || !b) continue;
    ambientEdges.push({
      from: a.cardId,
      to: b.cardId,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      dashed: Boolean(e.dashed),
      traversed: false,
      tier: e.tier,
      style: e.style,
    });
  }

  return {
    nodes: [...primaryNodes, ...ambientNodes],
    edges: [...ambientEdges, ...primaryEdges],
    blueprintSvg: profile.blueprintSvg,
    lamps: profile.lamps,
    cols: primaryNodes.reduce((m, n) => Math.max(m, n.col), 0) + 1,
    rows: primaryNodes.reduce((m, n) => Math.max(m, n.row), 0) + 1,
    visitedCount: primaryNodes.filter((n) => n.status === 'visited').length,
    totalCount: primaryNodes.length,
    unknownCount: primaryNodes.filter((n) => n.status === 'unknown').length,
  };
}
