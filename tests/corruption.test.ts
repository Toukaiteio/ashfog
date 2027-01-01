import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager, type GameState } from '../src/core';
import { exposurePerHour, fogEnvironment } from '../src/core/corruption';
import { corruptionSymptoms } from '../src/core/corruptionRules';
import { dexterityMinutes, payableSpellMp } from '../src/core/systems/progression';
import { getExtraConsumptionModifiers } from '../src/core/party';
import { renderBuffBarHtml } from '../src/ui/hudExtras';
import { corruptionStatDetailText, corruptionStatView } from '../src/ui/corruptionView';
import { buildWorldMapGraph } from '../src/core/systems/worldMap';
import { acceptBulletinNote, refreshNpcDynamic } from '../src/core/systems/npcEco';

let reg: ReturnType<typeof createContentRegistry>;
const engines: GameEngine[] = [];
beforeAll(() => { reg = createContentRegistry('zh-CN'); });
afterEach(() => { engines.splice(0).forEach(engine => engine.stop()); });

function setup(locationId = 'dorm_outskirts') {
  const saves = new SaveManager(new MemoryStorageAdapter(), reg);
  const engine = new GameEngine(reg, saves);
  engines.push(engine);
  engine.setAutoSave(false); engine.start(); engine.dispatch({ type: 'NEW_GAME', seed: 87 });
  engine.store.mutate(s => {
    s.phase = 'world'; s.locationId = locationId; s.time = 12 * 60;
    s.player.flags.prologue_completed = true;
    s.stats.corruption = 0; s.stats.nutrition = 60; s.stats.hp = 100;
    s.stats.hunger = s.stats.thirst = 100;
    s.equipment = {}; s.partyMembers = [];
    s.npcs.noah.status = 'normal'; s.npcs.noah.isCompanion = false;
    s.inventory = { stone_shard: 20, mat_tape: 10, scrap_wood: 10, saltbane: 2 };
  });
  const state = () => engine.store.getState();
  const advance = (minutes: number) => engine.effects.dispatch([{ type: 'advanceTime', minutes }]);
  return { engine, saves, state, advance };
}

describe('污染与现行地点玩法', () => {
  it('灾变前从零开局，正常时间推进不凭空污染', () => {
    const { engine, state, advance } = setup();
    engine.dispatch({ type: 'NEW_GAME', seed: 11 });
    expect(state().stats.corruption).toBe(0);
    advance(60);
    expect(state().stats.corruption).toBe(0);
    expect(corruptionStatView(reg, state()).active).toBe(false);
    expect(renderBuffBarHtml(engine)).not.toContain('corruption-status');
  });

  it('真实采集按暴露时间结算，不再叠固定费用；修好灯并连通宿舍后安全', () => {
    const { engine, state } = setup();
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'outskirts_scavenge_brick' })).toBe(true);
    expect(state().stats.corruption).toBeCloseTo(1, 6); // 午间4/h，15分钟
    expect(state().inventory.stone_shard).toBe(21);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'outskirts_fix_lamp' })).toBe(true);
    expect(fogEnvironment(state()).sheltered).toBe(true);
    const before = state().stats.corruption;
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'outskirts_scavenge_brick' })).toBe(true);
    expect(state().stats.corruption).toBeLessThan(before);
  });

  it('短行动和长行动的暴露、恢复与燃料累计一致，跨昼夜边界按各时段计算', () => {
    for (const locationId of ['dorm_outskirts', 'dorm_hub']) {
      const one = setup(locationId), many = setup(locationId);
      one.engine.store.mutate(s => { s.stats.corruption = 50; s.stats.nutrition = 100; });
      many.engine.store.mutate(s => { s.stats.corruption = 50; s.stats.nutrition = 100; });
      one.advance(60);
      for (let i = 0; i < 12; i++) many.advance(5);
      expect(many.state().stats.corruption).toBeCloseTo(one.state().stats.corruption, 6);
      expect(many.state().dormLampFuelHours).toBeCloseTo(one.state().dormLampFuelHours, 6);
    }
    const { engine, state, advance } = setup();
    engine.store.mutate(s => { s.time = 9 * 60 + 30; });
    advance(60);
    expect(state().stats.corruption).toBeCloseTo(6, 6); // 30分钟×8/h + 30分钟×4/h
  });

  it('低营养短休息也会连续恢复，燃料耗尽只保护有效时长', () => {
    const { engine, state, advance } = setup('dorm_hub');
    engine.store.mutate(s => {
      s.stats.corruption = 50; s.dormLampFuelHours = 0.25;
      s.npcs.noah.status = 'coma'; s.noahCorruption = 60;
    });
    advance(120);
    expect(state().dormLampFuelHours).toBe(0);
    expect(state().stats.corruption).toBeCloseTo(56.5, 6); // 前15分钟−0.5，后105分钟渗雾+7
    expect(state().noahCorruption).toBeCloseTo(59.5, 6);
    expect(engine.simulation.hasLampShelter()).toBe(false);
  });

  it('当晚的亮灯、微光、熄灯选择立即影响整晚恢复，不沿用上一次档位', () => {
    for (const [choiceId, mode, rate] of [
      ['hub_sleep_vigil_lit', 'lit', 2],
      ['hub_sleep_vigil_dim', 'dim', 1.6],
      ['hub_sleep_until_morning', 'dark', 1],
    ] as const) {
      const { engine, state } = setup('dorm_hub');
      engine.store.mutate(s => {
        s.time = 23 * 60; s.stats.corruption = 50; s.inventory.mat_dust = 1;
        s.vigilLight = mode === 'dark' ? 'lit' : 'dark';
      });
      expect(engine.dispatch({ type: 'CHOOSE', choiceId })).toBe(true);
      expect(state().vigilLight).toBe(mode);
      expect(state().stats.corruption).toBeCloseTo(50 - rate * (state().time - 23 * 60) / 60, 6);
    }
  });

  it('总灯熄灭时寝室和304的地图、状态与污染结算一致，校园恢复后不再依赖燃料', () => {
    const { engine, state, advance } = setup('dorm_hub');
    engine.store.mutate(s => {
      s.dormLampFuelHours = 0;
      s.player.flags.preview_ailin_stage = 'visiting';
    });
    expect(buildWorldMapGraph(engine).nodes.find(n => n.isCurrent)?.id).toBe('dorm_304');
    for (const id of ['dorm_hub', 'dorm_304', 'dorm_hall']) {
      expect(buildWorldMapGraph(engine).nodes.find(n => n.id === id)?.safe).toBe(false);
    }
    expect(corruptionStatDetailText(reg, state())).toContain('薄雾渗入');
    advance(60);
    expect(state().stats.corruption).toBe(4);
    engine.store.mutate(s => { s.player.flags.campus_restored = true; });
    expect(buildWorldMapGraph(engine).nodes.find(n => n.id === 'dorm_304')?.safe).toBe(true);
    advance(60);
    expect(state().stats.corruption).toBe(2);
  });

  it('离开宿舍仍会消耗灯燃料，安置的诺亚独立静养；实际搬运时不能隔空恢复', () => {
    const { engine, state, advance } = setup('oran_avenue');
    engine.store.mutate(s => { s.npcs.noah.status = 'coma'; s.noahCorruption = 60; });
    advance(60);
    expect(state().noahCorruption).toBe(58);
    expect(state().dormLampFuelHours).toBe(71);
    expect(state().stats.corruption).toBeCloseTo(4, 6);
    engine.store.mutate(s => { s.partyMembers = ['noah']; });
    advance(60);
    expect(state().noahCorruption).toBe(58);
    expect(getExtraConsumptionModifiers(1)).toEqual({ survivalCostDelta: 0.1 });
  });

  it('从灯下出发经过有雾路段会累积，返回途中不能拿出发点或终点的整段恢复', () => {
    const { engine, state } = setup('dorm_hall');
    engine.store.mutate(s => { s.unlockedHud.map = true; s.stats.corruption = 10; });
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'dorm_outskirts' })).toBe(true);
    expect(state().stats.corruption).toBeCloseTo(10 + 4 / 12, 6);
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'dorm_hall' })).toBe(true);
    expect(state().stats.corruption).toBeCloseTo(10 + 4 / 6, 6);
    expect(state()).not.toHaveProperty('exploreDeckV2');
  });

  it('长途护送按沿路防护结算，不在车站白拿恢复，也不视作独闯浓雾', () => {
    const { engine, state } = setup('oran_station');
    engine.store.mutate(s => { s.player.flags.homecoming_departed = true; s.stats.corruption = 10; });
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 120, exposure: { escorted: true, traveling: true } }]);
    expect(state().stats.corruption).toBeCloseTo(12, 6); // 午间护送1/h
  });

  it('护具实际减少新暴露，破损失效；高污染和警告始终读属性栏原值', () => {
    const { engine, state } = setup();
    const unprotected = exposurePerHour(reg, state());
    engine.store.mutate(s => { s.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 100, maxDurability: 100 }; });
    expect(exposurePerHour(reg, state())).toBeCloseTo(unprotected * 0.9);
    engine.store.mutate(s => { s.equipment.outerwear!.durability = 1; s.stats.corruption = 65; });
    expect(exposurePerHour(reg, state())).toBe(unprotected);
    engine.store.mutate(s => { s.equipment.accessory = { itemId: 'lina_bracelet', durability: 100, maxDurability: 100 }; });
    expect(corruptionSymptoms(state()).id).toBe('severe');
    expect(dexterityMinutes(state(), 10)).toBe(12);
    expect(payableSpellMp(state(), 10)).toBeCloseTo(12);
    expect(corruptionStatDetailText(reg, state())).toContain('严重侵蚀');
    expect(corruptionStatDetailText(reg, state())).toContain('每小时污染 +2');
  });

  it('污染详情集中读取属性快照，数值不变时也跟随环境、护幕和恢复条件更新', () => {
    const { engine, state } = setup();
    const snapshot = structuredClone<GameState>(state());
    snapshot.stats.corruption = 65;
    const before = structuredClone(snapshot);
    expect(corruptionStatView(reg, snapshot)).toMatchObject({ stage: 'severe', status: '严重' });
    expect(corruptionStatDetailText(reg, snapshot)).toContain('污染 65 / 100');
    expect(corruptionStatDetailText(reg, snapshot)).toContain('每小时污染 +4');
    expect(snapshot).toEqual(before);
    expect(state().stats.corruption).toBe(0);
    snapshot.player.flags.campus_ward_site = snapshot.locationId;
    expect(corruptionStatDetailText(reg, snapshot)).toContain('护幕保护');
    expect(corruptionStatDetailText(reg, snapshot)).toContain('暂不累积');
    snapshot.locationId = 'dorm_hub'; snapshot.stats.nutrition = 100;
    expect(corruptionStatDetailText(reg, snapshot)).toContain('每小时恢复 3');
    expect(corruptionStatDetailText(reg, snapshot)).toContain('作业耗时与施法消耗增加20%');
    expect(renderBuffBarHtml(engine, snapshot)).not.toMatch(/corruption-status|corruption-detail|严重侵蚀/);
    expect(reg.coreStats().map(s => s.id)).toContain('corruption');
  });

  it('一次护幕保护一个地点行动，之后恢复暴露；直接接触危险晶体仍单独结算', () => {
    const { engine, state } = setup();
    engine.store.mutate(s => { s.player.flags.campus_ward_site = s.locationId; });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'outskirts_scavenge_brick' })).toBe(true);
    expect(state().stats.corruption).toBe(0);
    expect(state().player.flags.campus_ward_site).toBe(false);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'outskirts_scavenge_brick' })).toBe(true);
    expect(state().stats.corruption).toBeCloseTo(1);
    engine.store.mutate(s => { s.locationId = 'magic_tower'; s.player.flags.campus_restored = true; s.stats.corruption = 0; });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'tower_pick_crystal' })).toBe(true);
    expect(state().stats.corruption).toBe(6);
  });

  it('危急污染在雾中耗损体力但保留退路，灯下和净化药可恢复且症状随之解除', () => {
    const { engine, state, advance } = setup();
    engine.store.mutate(s => { s.stats.corruption = 84; s.stats.hp = 20; });
    advance(60);
    expect(state().stats.hp).toBe(17); // 午间4/h，15分钟后越过85，只结算余下45分钟。
    engine.store.mutate(s => { s.stats.corruption = 100; s.stats.hp = 2; });
    advance(60);
    expect(state().stats.hp).toBe(1);
    engine.store.mutate(s => { s.locationId = 'dorm_hub'; s.stats.corruption = 42; });
    advance(60);
    expect(state().stats.hp).toBeGreaterThan(1);
    expect(state().stats.corruption).toBe(40);
    expect(engine.dispatch({ type: 'USE_ITEM', itemId: 'saltbane' })).toBe(true);
    expect(corruptionSymptoms(state()).id).toBe('mild');
    expect(dexterityMinutes(state(), 10)).toBe(10);
  });

  it('存读档保留小数和实际进度，剥离旧卡牌现场，不发牌、不重复治疗或扣费', () => {
    const { engine, state, saves, advance } = setup();
    advance(7);
    const expected = state().stats.corruption;
    engine.store.mutate(s => { Object.assign(s, { exploreDeckV2: { mode: 'region', queue: ['retired'] }, exploreDeck: {}, locationCards: { old: {} } }); });
    saves.save('manual_1', state());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(state().stats.corruption).toBe(expected);
    for (const key of ['exploreDeckV2', 'exploreDeck', 'locationCards']) expect(state()).not.toHaveProperty(key);
    advance(8);
    expect(state().stats.corruption).toBeCloseTo(1, 6);
  });

  it('清理旧卡池每日状态时保留商店与公告交换进度，读档不能重复领取', () => {
    const { engine, state, saves } = setup('dorm_hall');
    engine.store.mutate(s => { s.inventory.clean_water = 2; });
    refreshNpcDynamic(engine);
    expect(acceptBulletinNote(engine, 'bn_rope_water')).toBe(true);
    const dynamic = structuredClone(state().npcDynamic);
    const inventory = { ...state().inventory };
    engine.store.mutate(s => {
      Object.assign(s.npcDynamic, {
        hallScoutingByRegion: { dorm_outskirts: 'dense_fog' },
        hallTrialPassed: true, veraEmergencyCooldownUntilDay: 9,
        veraOrder: { id: 'retired' },
        bulletinNotes: [...dynamic.bulletinNotes!, { id: 'retired', kind: 'evac', text: 'retired' }],
      });
    });
    saves.save('manual_1', state());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(state().npcDynamic).toEqual(dynamic);
    expect(acceptBulletinNote(engine, 'bn_rope_water')).toBe(false);
    expect(state().inventory).toEqual(inventory);
  });
});
