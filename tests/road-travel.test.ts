import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { UNIFIED_WORLD_NODES } from '../src/content/exploreMaps/worldGraph';
import { ensureRoadState, checkRoadHazard, roadThreat } from '../src/core/systems/roadRules';
import { estimatePathMinutes, findWorldMapPath } from '../src/core/systems/worldMap';
import { hasLampShelterAt } from '../src/core/corruption';
import { JourneyView, journeyHtml } from '../src/ui/JourneyView';
import { PortableCraftEngine } from '../src/core/systems/portableCraft';
import { CombatPlayback } from '../src/ui/CombatPlayback';
import { roadViewBox } from '../src/ui/roadMapPresentation';
import { buildWorldMapGraph } from '../src/core/systems/worldMap';

let reg: ReturnType<typeof createContentRegistry>;
const engines: GameEngine[] = [];
beforeAll(() => { reg = createContentRegistry('zh-CN'); });
afterEach(() => engines.splice(0).forEach(e => e.stop()));
function setup(locationId = 'oran_south_gate') {
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engines.push(engine); engine.setAutoSave(false); engine.start(); engine.dispatch({ type: 'NEW_GAME', seed: 71 });
  engine.store.mutate(s => {
    s.phase = 'world'; s.locationId = locationId; s.time = 720;
    Object.assign(s.player.flags, { prologue_completed: true, campus_restored: true, homecoming_departed: true, homecoming_arrived: true });
    s.stats.corruption = 0; s.stats.nutrition = 60; s.stats.hp = 100; s.stats.aether = 100;
    s.equipment = {}; s.partyMembers = []; s.npcs.noah.status = 'normal'; s.npcs.noah.isCompanion = false;
    s.inventory = { stone_shard: 15, mat_wire: 15, mat_tape: 15 }; s.unlockedHud.map = true;
    ensureRoadState(s).stopAtDiscoveries = false;
  });
  const state = () => engine.store.getState();
  const step = () => { const j = state().journey!; return engine.dispatch({ type: 'TRAVEL_STEP', journeyId: j.id, cursor: j.cursor }); };
  return { engine, state, step };
}

describe('固定道路地点与分段自动行进', () => {
  it('原有街区与新增道路都能实际抵达；最短路按路程而非圆点数量计算', () => {
    const { state } = setup();
    for (const node of UNIFIED_WORLD_NODES.filter(n => n.group === 'transit')) expect(reg.nodes.has(node.nodeId)).toBe(true);
    const path = findWorldMapPath(state(), 'south_gate', 'oran_station')!;
    expect(path.map(n => n.id)).toEqual(['south_gate', 'road_gate_watch', 'road_cargo_turn', 'oran_avenue', 'road_broken_arch', 'station_plaza', 'oran_station']);
    expect(estimatePathMinutes(state(), path)).toBe(41);
    for (const id of ['oran_book_street', 'oran_clock_tower', 'oran_guild_market', 'oran_river_walk', 'oran_inn_row']) {
      expect(findWorldMapPath(state(), 'south_gate', id)?.at(-1)?.nodeId).toBe(id);
    }
  });

  it('谨慎寻路会绕过已知危险，修好的主路重新成为较稳妥的短路', () => {
    const { engine, state } = setup();
    engine.store.mutate(s => { s.visitedNodes.push('road_gate_watch', 'road_cargo_turn', 'road_broken_arch'); });
    engine.dispatch({ type: 'SET_TRAVEL_OPTIONS', mode: 'safe' });
    const path = findWorldMapPath(state(), 'south_gate', 'oran_station')!;
    expect(path.map(n => n.id)).toContain('guild_market');
    expect(estimatePathMinutes(state(), path)).toBeGreaterThan(41);
    engine.store.mutate(s => { Object.assign(s.player.flags, { road_gate_lamp: true, road_cargo_lamp: true, road_arch_lamp: true }); });
    expect(estimatePathMinutes(state(), findWorldMapPath(state(), 'south_gate', 'oran_station')!)).toBe(41);
  });

  it('道路取景包含真实当前位置和相邻岔路，不把人物留在校园视野边缘', () => {
    const { engine } = setup('road_gate_watch');
    const graph = buildWorldMapGraph(engine), box = roadViewBox(graph)!;
    expect(graph.effect).toBe('ashfog');
    for (const id of ['road_gate_watch', 'road_cargo_turn', 'road_service_hut', 'south_gate']) {
      const n = graph.nodes.find(n => n.id === id)!;
      expect(n.x).toBeGreaterThan(box.x + 80); expect(n.x).toBeLessThan(box.x + box.w - 80);
      expect(n.y).toBeGreaterThan(box.y + 80); expect(n.y).toBeLessThan(box.y + box.h - 80);
    }
  });

  it('从标题读档重建界面后，即使行程状态未变也重新挂载控件', () => {
    const { engine, state } = setup();
    const view = new JourneyView(engine, () => true);
    const host = () => ({ hidden: false, innerHTML: '', querySelector: () => null, querySelectorAll: () => [] }) as unknown as HTMLElement;
    const first = host(), restored = host();
    view.render(first, state(), true); view.render(restored, state(), true);
    expect(first.innerHTML).toContain('data-route-mode'); expect(restored.innerHTML).toContain('data-route-mode');
    view.dispose();
  });

  it('开始行程不预扣时间，不提前探索后续地点；一步只推进当前路段，过期回调无效', () => {
    const { engine, state, step } = setup();
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'oran_station', deferred: true })).toBe(true);
    const j = { ...state().journey! };
    expect(state().time).toBe(720); expect(state().locationId).toBe('oran_south_gate');
    expect(state().visitedNodes).not.toContain('road_cargo_turn');
    expect(step()).toBe(true);
    expect(state().time).toBe(726); expect(state().locationId).toBe('road_gate_watch');
    expect(state().visitedNodes).toContain('road_gate_watch');
    expect(state().visitedNodes).not.toContain('oran_station');
    expect(engine.dispatch({ type: 'TRAVEL_STEP', journeyId: j.id, cursor: j.cursor })).toBe(false);
    expect(state().time).toBe(726);
  });

  it('首次发现停在真实地点，可以取消行程进行当地探索，不自动传送目的地', () => {
    const { engine, state, step } = setup();
    engine.dispatch({ type: 'SET_TRAVEL_OPTIONS', stopAtDiscoveries: true });
    engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'oran_station', deferred: true });
    step();
    expect(state().journey).toMatchObject({ status: 'paused', reason: 'discovery' });
    expect(state().locationId).toBe('road_gate_watch');
    expect(journeyHtml(engine, state())).toContain('发现了新的路边地点');
    expect(engine.dispatch({ type: 'TRAVEL_CANCEL' })).toBe(true);
    expect(state().journey).toBeUndefined();
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_observe_road_gate_watch' })).toBe(true);
  });

  it('读档保留已走路程，尚未结算的路段等待继续；旧计时器不能推进新周目', () => {
    const { engine, state, step } = setup();
    engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'oran_station', deferred: true }); step();
    const expected = structuredClone(state()); const j = { ...state().journey! };
    engine.saves.save('manual_1', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(state().time).toBe(expected.time); expect(state().stats.corruption).toBe(expected.stats.corruption);
    expect(state().journey).toMatchObject({ status: 'paused', cursor: 1 });
    expect(step()).toBe(false);
    expect(engine.dispatch({ type: 'TRAVEL_RESUME', deferred: true })).toBe(true);
    expect(state().time).toBe(expected.time);
    engine.dispatch({ type: 'NEW_GAME', seed: 72 });
    expect(engine.dispatch({ type: 'TRAVEL_STEP', journeyId: j.id, cursor: j.cursor })).toBe(false);
  });

  it('遭遇判定按危险分钟累计，与同一路程切成几次结算一致', () => {
    const one = setup(), many = setup();
    one.engine.store.mutate(s => { ensureRoadState(s).rngState = 8; });
    many.engine.store.mutate(s => { ensureRoadState(s).rngState = 8; });
    one.engine.store.mutate(s => { checkRoadHazard(s, 'road_cargo_turn', 40, false); });
    for (let i = 0; i < 8; i++) many.engine.store.mutate(s => { checkRoadHazard(s, 'road_cargo_turn', 5, false); });
    expect(one.state().roads?.hazardMinutes).toBeCloseTo(many.state().roads!.hazardMinutes);
    expect(one.state().roads?.rngState).toBe(many.state().roads?.rngState);
  });

  it('实际遇敌停在路上，遭遇可存读档，不能用取消行程跳过威胁', () => {
    const { engine, state, step } = setup('road_gate_watch');
    engine.store.mutate(s => { const data = ensureRoadState(s); data.rngState = 0; data.hazardMinutes = 9; });
    engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'road_cargo_turn', deferred: true }); step();
    expect(state().journey).toMatchObject({ status: 'encounter', enemyId: 'fog_hollow_hound' });
    expect(state().locationId).toBe('road_cargo_turn');
    expect(engine.dispatch({ type: 'TRAVEL_CANCEL' })).toBe(false);
    const expected = structuredClone(state().journey), random = state().roads?.rngState;
    engine.saves.save('manual_1', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(state().journey).toEqual(expected); expect(state().roads?.rngState).toBe(random);
    const t = state().time;
    expect(engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'detour' })).toBe(true);
    expect(state().time).toBe(t + 15); expect(state().journey?.status).toBe('paused');
    expect(engine.dispatch({ type: 'TRAVEL_RESUME' })).toBe(true); expect(state().journey).toBeUndefined();
  });

  it('遇敌后原路返回需要支付返程时间，不白送撤离或访问目的地', () => {
    const { engine, state, step } = setup('road_gate_watch');
    engine.store.mutate(s => { Object.assign(ensureRoadState(s), { rngState: 0, hazardMinutes: 9 }); });
    engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'oran_station', deferred: true }); step();
    expect(state().journey?.status).toBe('encounter');
    const t = state().time;
    expect(engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'withdraw' })).toBe(true);
    expect(state().time).toBe(t + 7); expect(state().locationId).toBe('road_gate_watch');
    expect(state().visitedNodes).not.toContain('oran_station');
  });

  it('真实战斗胜利让当地暂时安全，随后由玩家继续行程', () => {
    const { engine, state, step } = setup('road_gate_watch');
    engine.store.mutate(s => { Object.assign(ensureRoadState(s), { rngState: 0, hazardMinutes: 9 }); });
    engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'oran_station', deferred: true }); step();
    engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'fight' });
    expect(state().combat?.enemyId).toBe('fog_hollow_hound');
    engine.store.mutate(s => { s.combat!.hp = 1; });
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' });
    expect(state().journey?.status).toBe('paused'); expect(roadThreat(state(), 'road_cargo_turn')).toBe(0);
    expect(state().locationId).toBe('road_cargo_turn');
  });

  it('修好分灯同时改变安全标签、污染与魔物风险，回收容器只领取一次', () => {
    const { engine, state } = setup('road_gate_watch');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_search_road_gate_watch' })).toBe(true);
    const inventory = { ...state().inventory };
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_search_road_gate_watch' })).toBe(false);
    expect(state().inventory).toEqual(inventory);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_repair_road_gate_watch' })).toBe(true);
    expect(hasLampShelterAt(state())).toBe(true); expect(roadThreat(state(), 'road_gate_watch')).toBe(0);
    const before = state().stats.corruption;
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 30 }]);
    expect(state().stats.corruption).toBeLessThan(before);
  });

  it('工坊强敌、断线与制作构成完整探索收益，不能重复取得棱片', () => {
    const { engine, state } = setup('road_workshop_core');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_isolate_workshop' })).toBe(false);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_challenge_road_workshop_core' })).toBe(true);
    expect(state().combat).toMatchObject({ enemyId: 'fog_masonry_beast', maxPoise: 4 });
    engine.store.mutate(s => { s.combat!.hp = 1; }); engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' });
    expect(state().player.flags.road_workshop_guard_defeated).toBe(true);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_isolate_workshop' })).toBe(true);
    expect(roadThreat(state(), 'road_workshop_yard')).toBe(0);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_isolate_workshop' })).toBe(false);
    expect(new PortableCraftEngine(engine).craft('craft_survey_lamp').ok).toBe(true);
    expect(state().inventory.equip_survey_lamp).toBe(1);
  });

  it('工坊守卫阻住入口，不能靠绕行进入；战斗存档保留守卫血量与途中进度', () => {
    const { engine, state, step } = setup('road_workshop_yard');
    engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'road_workshop_core', deferred: true }); step();
    expect(state().journey).toMatchObject({ status: 'encounter', enemyId: 'fog_masonry_beast' });
    expect(engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'detour' })).toBe(false);
    expect(journeyHtml(engine, state())).not.toContain('data-journey-response="detour"');
    engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'fight' });
    engine.store.mutate(s => { s.combat!.hp = 17; });
    const j = structuredClone(state().journey), t = state().time;
    engine.saves.save('road_combat', state()); engine.dispatch({ type: 'LOAD_SLOT', slotId: 'road_combat' });
    expect(state().journey).toEqual(j); expect(state().combat?.hp).toBe(17); expect(state().time).toBe(t);
    engine.store.mutate(s => { s.combat!.hp = 1; }); engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' });
    expect(state().player.flags.road_workshop_guard_defeated).toBe(true);
    expect(engine.dispatch({ type: 'TRAVEL_RESUME' })).toBe(true);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'road_isolate_workshop' })).toBe(true);
  });

  it('途中战败或撤退回到上一落脚点并支付返程，撤退仍播放终局战斗', () => {
    for (const result of ['retreat', 'defeat'] as const) {
      const { engine, state, step } = setup('road_workshop_yard');
      engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'road_workshop_core', deferred: true }); step();
      engine.dispatch({ type: 'TRAVEL_RESPONSE', response: 'fight' });
      const t = state().time;
      const playback = new CombatPlayback(engine);
      engine.store.mutate(s => {
        if (result === 'retreat') { s.combat!.staggered = true; s.combat!.intent = { kind: 'staggered', label: '失衡' }; }
        else { s.stats.hp = 1; s.combat!.intent = { kind: 'attack', label: '攻击', damage: 20 }; }
      });
      expect(playback.submit({ type: 'COMBAT_ACTION', action: result === 'retreat' ? 'retreat' : 'attack' })).toBe(true);
      expect(playback.sequence?.result).toBe(result);
      expect(playback.busy).toBe(true);
      expect(state().locationId).toBe('road_workshop_yard'); expect(state().time).toBe(t + 8);
      expect(state().journey).toBeUndefined(); expect(state().combat).toBeNull();
      expect(state().player.flags.road_workshop_guard_defeated).not.toBe(true);
      if (result === 'defeat') expect(state().stats.hp).toBe(1);
      playback.dispose();
    }
  });

  it('喷吐魔物在远处直接进攻，近战雾兽需要先逼近', () => {
    const { engine, state } = setup('road_workshop_yard');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'road_challenge_road_workshop_yard' });
    expect(state().combat).toMatchObject({ style: 'spitter', distance: 'far', intent: { kind: 'attack' } });
    const hp = state().stats.hp;
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    expect(state().stats.hp).toBeLessThan(hp);
    const melee = setup('road_cargo_turn'); melee.engine.combat.start('fog_hollow_hound');
    expect(melee.state().combat?.intent?.kind).toBe('approach');
  });

  it('原返乡护送保留防护与主线可达性，普通探索不自动获得护送', () => {
    const { engine, state } = setup('oran_avenue');
    engine.store.mutate(s => { s.player.flags.homecoming_arrived = false; ensureRoadState(s).hazardMinutes = 100; });
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'oran_station' })).toBe(true);
    expect(state().locationId).toBe('oran_station'); expect(state().journey).toBeUndefined(); expect(state().combat).toBeNull();
  });
});
