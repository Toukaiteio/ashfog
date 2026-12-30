import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { buildExploreMapGraph } from '../src/core/systems/exploreMap';

function makeEngine(regionId = 'dorm_outskirts') {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 42 });
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.locationId = regionId;
    s.time = 12 * 60;
    s.stats.hp = 60;
    s.stats.aether = 10;
    s.stats.corruption = 0;
    if (regionId === 'rooftop') s.questItems = { ...(s.questItems ?? {}), dorm_spare_key: 1 };
  });
  engine.deckEngineV2.enterRegion(regionId);
  return engine;
}

describe('区域探索地图', () => {
  it('生成连通拓扑、当前节点标记与未知区域虚线边', () => {
    const engine = makeEngine('dorm_outskirts');
    const state = engine.store.getState();
    const deck = state.exploreDeckV2!;
    const graph = buildExploreMapGraph(state, deck);

    expect(graph.totalCount).toBeGreaterThanOrEqual(4);
    expect(graph.nodes.length).toBeGreaterThanOrEqual(11);
    expect(graph.edges.length).toBeGreaterThanOrEqual(12);
    expect(graph.blueprintSvg).toBe('');
    expect(graph.nodes.filter((n) => n.isCurrent)).toHaveLength(1);
    expect(graph.unknownCount).toBeGreaterThan(0);
    expect(graph.edges.some((e) => e.dashed)).toBe(true);
    expect(graph.nodes.some((n) => n.label === '未知区域')).toBe(true);
  });

  it('移动节点会保持槽位顺序不变并揭示目标节点', () => {
    const engine = makeEngine('dorm_outskirts');
    const initialDeck = engine.store.getState().exploreDeckV2!;
    const initialOrder = [...(initialDeck.mapNodeIds ?? [])];
    const targetId = initialDeck.queue[initialDeck.queue.length - 1];
    const beforeTime = engine.store.getState().time;

    expect(engine.dispatch({ type: 'EXPLORE_V2_MOVE', cardId: targetId })).toBe(true);

    const after = engine.store.getState();
    const afterDeck = after.exploreDeckV2!;
    expect(afterDeck.currentCardId).toBe(targetId);
    expect(afterDeck.mapNodeIds).toEqual(initialOrder);
    expect(afterDeck.revealedCards).toContain(targetId);
    expect(after.time).toBe(beforeTime + 4);
  });

  it('调查会揭示未知节点，休整会推进时间并恢复少量状态（室外浓雾增加污染）', () => {
    const engine = makeEngine('dorm_outskirts');
    const beforeGraph = buildExploreMapGraph(engine.store.getState(), engine.store.getState().exploreDeckV2!);
    const beforeTime = engine.store.getState().time;

    expect(engine.dispatch({ type: 'EXPLORE_V2_INVESTIGATE' })).toBe(true);
    const afterInvGraph = buildExploreMapGraph(engine.store.getState(), engine.store.getState().exploreDeckV2!);
    expect(afterInvGraph.unknownCount).toBe(beforeGraph.unknownCount - 1);
    expect(engine.store.getState().time).toBe(beforeTime + 6);

    engine.store.mutate((s) => {
      s.exploreDeckV2!.dayModifier = 'dense_fog';
    });
    const hpBefore = engine.store.getState().stats.hp;
    const mpBefore = engine.store.getState().stats.aether;
    const corrBefore = engine.store.getState().stats.corruption;
    expect(engine.dispatch({ type: 'EXPLORE_V2_REST' })).toBe(true);
    expect(engine.store.getState().time).toBe(beforeTime + 21);
    expect(engine.store.getState().stats.hp).toBe(hpBefore + 3);
    expect(engine.store.getState().stats.aether).toBe(mpBefore + 4);
    expect(engine.store.getState().stats.corruption).toBeGreaterThan(corrBefore);
  });

  it('读档后完整保留地图节点顺序、已揭示节点和提示文本', () => {
    const engine = makeEngine('campus_shop');
    engine.dispatch({ type: 'EXPLORE_V2_INVESTIGATE' });
    const snapshot = engine.store.getState().exploreDeckV2!;
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    engine.store.mutate((s) => { s.exploreDeckV2 = null; });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });

    const loaded = engine.store.getState().exploreDeckV2!;
    expect(loaded.mapNodeIds).toEqual(snapshot.mapNodeIds);
    expect(loaded.revealedCards).toEqual(snapshot.revealedCards);
    expect(loaded.mapLastNote).toBe(snapshot.mapLastNote);
  });

  it('不同校园区域使用各自对应的空间拓扑，而不是套用同一张草图', () => {
    const sig = (regionId: string) => {
      const engine = makeEngine(regionId);
      const graph = buildExploreMapGraph(engine.store.getState(), engine.store.getState().exploreDeckV2!);
      return graph.nodes.slice(0, 4).map((n) => `${n.x},${n.y}`).join('|');
    };
    const corridor = sig('teaching_corridor');
    const shop = sig('campus_shop');
    const outskirts = sig('dorm_outskirts');
    const rooftop = sig('rooftop');
    const boiler = sig('boiler_room');
    expect(new Set([corridor, shop, outskirts, rooftop, boiler]).size).toBe(5);
  });
});
