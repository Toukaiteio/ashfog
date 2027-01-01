import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { UNIFIED_WORLD_NODES } from '../src/content/exploreMaps/worldGraph';
import { buildWorldMapGraph } from '../src/core/systems/worldMap';
import { findStoryMapPath, storyMapPreviewNode } from '../src/core/systems/storyMapTravel';
import { buildWarFogSvg, edgePath } from '../src/ui/worldMapPresentation';
import { StoryMapEffects } from '../src/ui/StoryMapEffects';

let reg: ReturnType<typeof createContentRegistry>;
let engine: GameEngine;
beforeAll(() => { reg = createContentRegistry(); });
beforeEach(() => {
  engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 71 });
});
afterEach(() => { engine.stop(); });

function choose(...ids: string[]): void {
  for (const choiceId of ids) expect(engine.dispatch({ type: 'CHOOSE', choiceId })).toBe(true);
}
function arrive(): void { choose('departure_go', 'station_board', 'train_arrive'); }
function assertRevealed(ids: string[]): void {
  const graph = buildWorldMapGraph(engine);
  const fog = buildWarFogSvg(graph.width, graph.height, graph.effect, graph.nodes, graph.edges, null);
  for (const id of ids) {
    const node = graph.nodes.find(n => n.id === id)!;
    expect(node.visited, id).toBe(true);
    expect(fog.foggedIds.has(id), id).toBe(false);
  }
  for (let i = 1; i < ids.length; i++) {
    const a = ids[i - 1], b = ids[i];
    const edge = graph.edges.find(e => e.from === a && e.to === b || e.from === b && e.to === a);
    if (edge) expect(fog.svg).toContain(`d="${edgePath(edge)}" fill="none" stroke="black"`);
  }
}

describe('剧情移动解锁沿途地图记忆', () => {
  it('预览路线不解锁；抵达校门后，动画实际经过的街区都保留地点名和已到访状态', () => {
    arrive();
    const route = findStoryMapPath(engine.store.getState(), 'oran_station', 'south_gate')!;
    const ids = route.map(n => n.id);
    // 保持当前演出中的街区路线，不把预览/记录换成另一条寻路结果。
    expect(ids).toEqual(['oran_station', 'station_plaza', 'book_street', 'clock_tower', 'guild_market', 'south_gate']);
    const preview = buildWorldMapGraph(engine);
    expect(preview.nodes.find(n => n.id === 'south_gate')?.pathIds).toEqual(ids);
    for (const n of route.slice(1)) expect(engine.store.getState().visitedNodes).not.toContain(n.nodeId);

    const entered: string[] = [];
    engine.bus.on('NODE_ENTERED', e => entered.push(e.nodeId));
    choose('arrival_go_university');
    assertRevealed(ids);
    for (const n of route) expect(engine.store.getState().visitedNodes).toContain(n.nodeId);
    expect(entered).toEqual(['prologue_enrollment']);
    expect(engine.store.getState().time).toBe(14 * 60 + 10);
    expect(engine.store.getState().wallet?.balance).toBe(1980);
    expect(engine.store.getState().npcs.noah.met).toBe(false);
    // 路过只更新地图记忆；旁支道路、远处城镇和室内仍未到访。
    for (const id of ['river_walk', 'inn_row', 'road_gate_watch', 'qinghe_town', 'rooftop']) {
      expect(buildWorldMapGraph(engine).nodes.find(n => n.id === id)?.visited, id).toBe(false);
    }
    expect(engine.store.getState().visitedNodes).not.toContain('dorm_hall');
  });

  it('校门到寝室和次晨去广场的路线都写入记录，重复存读档不丢失或重复添加', () => {
    arrive(); choose('arrival_go_university');
    const route = findStoryMapPath(engine.store.getState(), 'south_gate', 'dorm_hub')!;
    choose('enrollment_go_dorm');
    assertRevealed(route.map(n => n.id));
    expect(engine.store.getState().inventory.warm_bread).toBe(1);
    expect(engine.store.getState().visitedNodes).not.toContain('region_rooftop');
    expect(engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' })).toBe(true);
    choose('dorm_chat_town', 'dorm_chat_ask_lamp', 'dorm_rest');
    const morningRoute = findStoryMapPath(engine.store.getState(), 'dorm_hub', 'central_plaza')!;
    expect(engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' })).toBe(true);
    assertRevealed([...route, ...morningRoute].map(n => n.id));
    const visited = [...engine.store.getState().visitedNodes];
    for (let i = 0; i < 2; i++) {
      engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
      engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
      expect(engine.store.getState().visitedNodes).toEqual(visited);
      assertRevealed([...route, ...morningRoute].map(n => n.id));
    }
    expect(new Set(visited).size).toBe(visited.length);
  });

  it('同版本旧档补回已完成的序章路段，不重放中途剧情或改变人物、物资、时间与随机数', () => {
    arrive(); choose('arrival_go_university');
    engine.store.mutate(s => {
      // 模拟此前版本只保存剧情节点，没有途中地点的存档。
      s.visitedNodes = s.visitedNodes.filter(id => id.startsWith('prologue_'));
    });
    const before = structuredClone(engine.store.getState());
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const events: string[] = [];
    engine.bus.on('NODE_ENTERED', e => events.push(e.nodeId));
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    const after = engine.store.getState();
    for (const field of ['locationId', 'time', 'rngState', 'wallet', 'inventory', 'questItems', 'npcs', 'quests', 'regionIntel', 'log', 'triggeredOnce'] as const) {
      expect(after[field], field).toEqual(before[field]);
    }
    expect(events).toEqual([]);
    assertRevealed(findStoryMapPath(after, 'oran_station', 'south_gate')!.map(n => n.id));
    expect(after.visitedNodes).not.toContain('dorm_hub');
    expect(after.visitedNodes).not.toContain('road_gate_watch');
  });

  it('到站前的存档不会提前揭开奥兰街区，已到站但未出发的存档也不预解锁路线', () => {
    choose('departure_go', 'station_board');
    for (const proceed of [false, true]) {
      if (proceed) choose('train_arrive');
      engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
      engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
      const graph = buildWorldMapGraph(engine);
      for (const id of ['station_plaza', 'book_street', 'clock_tower', 'guild_market', 'south_gate']) {
        expect(graph.nodes.find(n => n.id === id)?.visited, id).toBe(false);
      }
    }
  });

  it('读到地名只提供镜头提示，不把回忆中的家乡记为实际到访', () => {
    arrive(); choose('arrival_go_university', 'enrollment_go_dorm');
    engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
    choose('dorm_chat_town');
    const before = [...engine.store.getState().visitedNodes];
    const node = engine.currentNode();
    const log = engine.store.getState().log.find(e => e.key === 'prologue.node.prologue_dorm_chat.log_town_2')!;
    expect(new StoryMapEffects().revealFocus(engine.store.getState().runId, node, log, log.text.length, 'complete')?.nodeId).toBe('qinghe_town');
    expect(engine.store.getState().visitedNodes).toEqual(before);
    expect(buildWorldMapGraph(engine).nodes.find(n => n.id === 'qinghe_town')?.visited).toBe(false);
  });

  it('读到青河镇后持久保留相同揭雾范围，换场景与存读档不丢失，也不开放通行', () => {
    arrive(); choose('arrival_go_university', 'enrollment_go_dorm');
    engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
    choose('dorm_chat_town');
    const entry = engine.store.getState().log.find(e => e.key === 'prologue.node.prologue_dorm_chat.log_town_2')!;
    const threshold = entry.text.indexOf('青河镇') + '青河镇'.length;
    const before = structuredClone(engine.store.getState());
    expect(engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: threshold - 1 })).toBe(false);
    expect(engine.store.getState().revealedMapNodes).toEqual([]);
    expect(engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: threshold })).toBe(true);
    expect(engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: entry.text.length })).toBe(false);
    expect(engine.store.getState().revealedMapNodes).toEqual(['qinghe_town']);
    for (const field of ['visitedNodes', 'locationId', 'time', 'stats', 'rngState', 'wallet', 'inventory', 'npcs', 'quests', 'regionIntel'] as const) {
      expect(engine.store.getState()[field], field).toEqual(before[field]);
    }
    const assertPreview = () => {
      const graph = buildWorldMapGraph(engine);
      const target = graph.nodes.find(n => n.id === 'qinghe_town')!;
      expect(target).toMatchObject({ revealed: true, visited: false, reachable: false, action: 'none', exploration: null });
      const preview = buildWarFogSvg(graph.width, graph.height, 'none', graph.nodes, graph.edges, 'qinghe_town');
      const ended = buildWarFogSvg(graph.width, graph.height, 'none', graph.nodes, graph.edges, null);
      expect(ended.svg).toBe(preview.svg);
      expect(ended.foggedIds.has('qinghe_town')).toBe(false);
      expect(ended.foggedIds.has('qinghe_station')).toBe(true);
    };
    assertPreview();
    choose('dorm_chat_ask_lamp', 'dorm_rest');
    for (const slotId of ['manual_1', 'auto']) {
      engine.dispatch({ type: 'SAVE_SLOT', slotId });
      engine.dispatch({ type: 'LOAD_SLOT', slotId });
      assertPreview();
      expect(engine.store.getState().revealedMapNodes).toEqual(['qinghe_town']);
    }
  });

  it('魔力塔爆炸、救出诺亚及回寝存读档均不揭开未知地名，已到访和已介绍的地点仍保留', () => {
    arrive(); choose('arrival_go_university', 'enrollment_go_dorm');
    expect(engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' })).toBe(true);
    choose('dorm_chat_town');
    const entry = engine.store.getState().log.find(e => e.key === 'prologue.node.prologue_dorm_chat.log_town_2')!;
    expect(engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: entry.text.length })).toBe(true);
    choose('dorm_chat_ask_lamp', 'dorm_rest');
    expect(engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' })).toBe(true);
    choose('plaza_incident_cough', 'plaza_go_gather', 'candy_take', 'candy_wait');

    const assertNames = () => {
      const state = structuredClone(engine.store.getState());
      const graph = buildWorldMapGraph(engine);
      const fog = buildWarFogSvg(graph.width, graph.height, graph.effect, graph.nodes, graph.edges, null);
      expect(graph.effect).not.toBe('none');
      expect(fog.svg).toBe('');
      for (const id of ['rooftop', 'shed_yard', 'back_lot', 'qinghe_station', 'road_gate_watch']) {
        expect(graph.nodes.find(n => n.id === id), id).toMatchObject({ visited: false, revealed: false });
        expect(fog.foggedIds.has(id), id).toBe(true);
      }
      for (const id of ['oran_station', 'south_gate', 'dorm_hub', 'central_plaza', 'qinghe_town']) {
        expect(fog.foggedIds.has(id), id).toBe(false);
      }
      expect(engine.store.getState()).toEqual(state);
    };

    assertNames();
    for (const choiceId of ['disaster_blackout', 'awaken_save_noah', 'rescue_return_dorm', 'arrive_rescue_settle']) {
      choose(choiceId);
      assertNames();
      for (const slotId of ['manual_1', 'auto']) {
        engine.dispatch({ type: 'SAVE_SLOT', slotId });
        engine.dispatch({ type: 'LOAD_SLOT', slotId });
        assertNames();
        expect(engine.store.getState().revealedMapNodes).toEqual(['qinghe_town']);
      }
    }
    expect(engine.currentNode().id).toBe('dorm_hub');
    expect(engine.store.getState().npcs.noah.status).toBe('coma');
  });

  it('旧档根据阅读位置补回已介绍的地点，未读关键词和后续排队对白不提前揭雾', () => {
    arrive(); choose('arrival_go_university', 'enrollment_go_dorm');
    engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
    choose('dorm_chat_town');
    const state = engine.store.getState();
    const entry = state.log.find(e => e.key === 'prologue.node.prologue_dorm_chat.log_town_2')!;
    const threshold = entry.text.indexOf('青河镇') + '青河镇'.length;
    for (const read of [false, true]) {
      engine.store.mutate(s => {
        delete s.revealedMapNodes;
        s.storyReading = { nodeId: s.locationId, entryId: entry.id, visibleChars: threshold - (read ? 0 : 1), mapEffectTriggered: false };
      });
      engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
      engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
      expect(engine.store.getState().revealedMapNodes).toEqual(read ? ['qinghe_town'] : []);
      const graph = buildWorldMapGraph(engine);
      const fog = buildWarFogSvg(graph.width, graph.height, 'none', graph.nodes, graph.edges, null);
      expect(fog.foggedIds.has('qinghe_town')).toBe(!read);
      expect(graph.nodes.find(n => n.id === 'qinghe_town')?.visited).toBe(false);
    }
  });

  it('回忆中的临时物件只借用镜头，不揭开所依附地点的永久迷雾', () => {
    const key = 'ai_ailin.account.lamp';
    const entry = { id: 'lamp', seq: 1, key, text: '回忆中的魔石灯', at: 0, style: 'narrative' as const };
    expect(storyMapPreviewNode(entry, entry.text.length)).toBeNull();
  });

  it('自由探索只记录实际结算的路段，行程被打断时不揭开剩余路线', () => {
    engine.store.mutate(s => {
      s.phase = 'world'; s.locationId = 'dorm_hub';
      s.player.flags.prologue_completed = true;
      s.visitedNodes = ['dorm_hub'];
    });
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'central_plaza', deferred: true })).toBe(true);
    const journey = engine.store.getState().journey!;
    expect(engine.dispatch({ type: 'TRAVEL_STEP', journeyId: journey.id, cursor: journey.cursor })).toBe(true);
    const state = engine.store.getState();
    expect(state.locationId).toBe('region_corridor_dorm');
    expect(state.visitedNodes).toContain('region_corridor_dorm');
    for (const id of journey.path.slice(2)) {
      expect(state.visitedNodes).not.toContain(UNIFIED_WORLD_NODES.find(n => n.id === id)!.nodeId);
    }
  });
});
