import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { getNpcLocation } from '../src/core/npc/schedule';
import { beginPartnership, exposePartnership } from '../src/core/relationship/PartnershipSystem';
import { buildWorldMapGraph } from '../src/core/systems/worldMap';
import { buildWarFogSvg } from '../src/ui/worldMapPresentation';

let reg: ReturnType<typeof createContentRegistry>;
let engine: GameEngine;
beforeAll(() => { reg = createContentRegistry('zh-CN'); });
beforeEach(() => {
  engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 71 });
  engine.store.mutate(s => {
    s.phase = 'world';
    s.locationId = 'dorm_outskirts';
    s.time = 4 * 1440 + 10 * 60;
    s.player.flags.prologue_completed = s.player.flags.campus_restored = true;
    s.player.flags.noah_awake = true;
    for (const id of ['noah', 'lina']) {
      s.npcs[id].met = true;
      s.npcs[id].status = 'normal';
      s.npcs[id].isCompanion = false;
    }
  });
});
afterEach(() => engine.stop());

function begin(...ids: string[]): void {
  engine.store.mutate(s => {
    for (const id of ids) expect(beginPartnership(s, reg, id)).toBe(true);
  });
}

function locations() {
  return buildWorldMapGraph(engine).nodes
    .filter(n => n.partners.length)
    .map(n => ({ id: n.id, names: n.partners.map(p => p.name) }));
}

describe('伴侣的地图位置标记', () => {
  it('旧档与高好感均不自动产生爱心，建立关系后立即显示，公开后保留', () => {
    engine.store.mutate(s => { delete s.partnerships; s.npcs.noah.attitude = 100; });
    expect(locations()).toEqual([]);
    begin('noah');
    expect(engine.store.getState().partnerships?.partners.noah.exposed).toBe(false);
    expect(locations()).toEqual([{ id: 'study_room', names: ['诺亚'] }]);
    engine.store.mutate(s => { exposePartnership(s, 'noah'); });
    expect(locations()).toEqual([{ id: 'study_room', names: ['诺亚'] }]);
  });

  it('诺亚随日程移动，兼容地图区域与实际房间的别名', () => {
    begin('noah');
    for (const [minutes, id] of [[8 * 60 + 45, 'water_room'], [10 * 60, 'study_room'],
      [11 * 60 + 45, 'dorm_hall'], [15 * 60 + 45, 'corridor_dorm'], [23 * 60 + 30, 'dorm_hub']] as const) {
      engine.store.mutate(s => { s.time = 4 * 1440 + minutes; });
      expect(locations()).toEqual([{ id, names: ['诺亚'] }]);
    }
  });

  it('莉娜会在大厅、食堂、自习室与 304 之间移动', () => {
    begin('lina');
    for (const [hour, id] of [[10, 'dorm_hall'], [12, 'canteen'], [20, 'study_room'], [22, 'dorm_304']] as const) {
      engine.store.mutate(s => { s.time = 4 * 1440 + hour * 60; });
      expect(locations()).toEqual([{ id, names: ['莉娜'] }]);
    }
  });

  it('照顾艾琳的优先日程覆盖常规地点，不能自由进入的 304 仍可标记', () => {
    begin('lina');
    engine.store.mutate(s => {
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'coma';
    });
    const room = buildWorldMapGraph(engine).nodes.find(n => n.id === 'dorm_304')!;
    expect(room.partners).toEqual([{ npcId: 'lina', name: '莉娜' }]);
    expect(room.reachable).toBe(false);
    expect(room.action).toBe('none');
  });

  it('同行时跟随玩家的地图落点，离队后恢复角色日程', () => {
    begin('noah');
    engine.store.mutate(s => {
      s.npcs.noah.isCompanion = true;
      s.locationId = 'homeward_noah_choice';
    });
    expect(locations()).toEqual([{ id: 'oran_station', names: ['诺亚'] }]);
    engine.store.mutate(s => { s.npcs.noah.isCompanion = false; });
    expect(locations()).toEqual([{ id: 'study_room', names: ['诺亚'] }]);
  });

  it('诺亚返乡后昼夜都标在青河镇，不因卧室未建为地图节点而消失', () => {
    begin('noah');
    engine.store.mutate(s => { s.player.flags.noah_homeward = true; });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('qinghe_town');
    expect(locations()).toEqual([{ id: 'qinghe_town', names: ['诺亚'] }]);
    engine.store.mutate(s => { s.time = 4 * 1440 + 23 * 60 + 30; });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('noah_family_room');
    expect(locations()).toEqual([{ id: 'qinghe_town', names: ['诺亚'] }]);
  });

  it('同地点的伴侣合并到一处，分开后各自显示，关系败露后全部移除', () => {
    begin('noah', 'lina');
    engine.store.mutate(s => { s.time = 4 * 1440 + 18 * 60; });
    expect(locations()).toEqual([{ id: 'dorm_hall', names: ['莉娜', '诺亚'] }]);
    engine.store.mutate(s => { s.time = 4 * 1440 + 20 * 60; });
    expect(locations()).toHaveLength(2);
    engine.store.mutate(s => { exposePartnership(s, 'noah'); });
    expect(locations()).toEqual([]);
  });

  it.each(['missing', 'dead', 'estranged'] as const)('%s 角色不显示位置，即使还在队伍里', status => {
    begin('noah');
    engine.store.mutate(s => { s.npcs.noah.status = status; s.npcs.noah.isCompanion = true; });
    expect(locations()).toEqual([]);
  });

  it.each(['runtime', 'flag'] as const)('永久离场后移除位置（%s）', source => {
    begin('noah');
    engine.store.mutate(s => {
      if (source === 'runtime') s.npcs.noah.permanentlyRemoved = true;
      else s.player.flags.noah_permanently_removed = true;
    });
    expect(locations()).toEqual([]);
  });

  it('爱心不改变迷雾、到访、探索或路线，不公开尚未解锁的隐藏节点', () => {
    const before = engine.store.getState();
    const graphBefore = buildWorldMapGraph(engine);
    const fogBefore = buildWarFogSvg(graphBefore.width, graphBefore.height, 'none', graphBefore.nodes, graphBefore.edges, null);
    begin('noah');
    const afterBegin = engine.store.getState();
    const graphAfter = buildWorldMapGraph(engine);
    expect(locations()).toEqual([{ id: 'study_room', names: ['诺亚'] }]);
    expect(buildWarFogSvg(graphAfter.width, graphAfter.height, 'none', graphAfter.nodes, graphAfter.edges, null)).toEqual(fogBefore);
    expect(graphAfter.nodes.map(({ partners: _, ...n }) => n)).toEqual(graphBefore.nodes.map(({ partners: _, ...n }) => n));
    expect(afterBegin.visitedNodes).toEqual(before.visitedNodes);
    expect(afterBegin.revealedMapNodes).toEqual(before.revealedMapNodes);
    expect(afterBegin.regionIntel).toEqual(before.regionIntel);
    expect(engine.store.getState()).toEqual(afterBegin);
    engine.store.mutate(s => { s.npcs.noah.isCompanion = true; s.locationId = 'exile_drain_room'; });
    expect(locations()).toEqual([]);
  });

  it('读档重新解析关系与日程，不遗留读档前的位置或标记', () => {
    begin('noah');
    engine.saves.save('manual_1', engine.store.getState());
    engine.store.mutate(s => { s.time = 4 * 1440 + 20 * 60; });
    expect(locations()).toEqual([{ id: 'dorm_hub', names: ['诺亚'] }]);
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(locations()).toEqual([{ id: 'study_room', names: ['诺亚'] }]);
    engine.store.mutate(s => { delete s.partnerships; });
    engine.saves.save('manual_2', engine.store.getState());
    begin('lina');
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_2' });
    expect(locations()).toEqual([]);
  });
});
