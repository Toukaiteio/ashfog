import { beforeAll, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { REGIONAL_ENCOUNTERS } from '../src/content/encounters/definitions';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { getWeather } from '../src/core/climate';
import { deriveEffectBadges } from '../src/core/effectBadges';
import { getAccessibleItemCount } from '../src/core/itemRouting';
import { RNG } from '../src/core/RNG';
import { GameStateSchema } from '../src/core/schemas';
import { readProgression } from '../src/core/systems/progression';
import { ENCOUNTER_RULES, encounterById, encounterEligible, rollRegionalEncounter } from '../src/core/systems/regionalEncounters';
import type { GameState } from '../src/core/types';

let reg: ReturnType<typeof createContentRegistry>;
beforeAll(() => { reg = createContentRegistry('zh-CN'); });
function make() {
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false); engine.start(); engine.dispatch({ type: 'NEW_GAME', seed: 81 });
  engine.store.mutate(s => {
    s.phase = 'world'; s.locationId = 'dorm_hall'; s.time = 3 * 1440 + 12 * 60;
    s.player.flags.prologue_completed = s.player.flags.horl_known = true;
    s.unlockedHud.map = true;
  });
  return engine;
}
function rollSeed(success: boolean) {
  for (let seed = 0; seed < 100; seed++) if (new RNG(seed).chance(ENCOUNTER_RULES.chance) === success) return seed;
  throw new Error('No deterministic test seed');
}
function prime(s: GameState, success = true) {
  s.regionalEncounters ??= { rngState: 0, day: Math.floor(s.time / 1440), dailyCount: 0, lastCheckAt: s.time - 61, areaDays: {}, records: {} };
  s.regionalEncounters.rngState = rollSeed(success);
}
function prepare(engine: GameEngine, id: string) {
  const def = encounterById(id)!;
  engine.store.mutate(s => {
    s.locationId = def.nodes[0]; s.time = 3 * 1440 + (def.hours[0] + 1) * 60;
    Object.assign(s.player.flags, { campus_restored: true, poplar_restored: true, family_reunited: true,
      homecoming_departed: true, homecoming_arrived: true, qinghe_arrived: true, noah_reunited: true,
      academy_enrolled: true, fountain_bed_fixed: true, water_valve_fixed: true, noah_awake: true });
    if (id === 'loose_lamp') s.player.flags.campus_restored = false;
    if (id === 'damp_register') s.player.flags.poplar_restored = false;
    s.npcs.noah.met = true; s.npcs.noah.status = 'normal'; s.npcs.noah.isCompanion = true;
    s.npcs.noah.attitude = s.npcs.noah.affection = 45;
    if (def.weather) {
      for (let seed = 0; seed < 100; seed++) if (def.weather.includes(getWeather(seed, s.time))) { s.climate.seed = seed; break; }
    }
    prime(s);
    if (def.follows) s.regionalEncounters!.records[def.follows.id] = { seen: 1, lastSeenAt: 0, completedAt: 0, optionId: def.follows.optionId };
    s.regionalEncounters!.records[id] = { seen: 1, lastSeenAt: s.time };
    s.regionalEncounters!.areaDays[def.area] = Math.floor(s.time / 1440);
    s.regionalEncounters!.lastCheckAt = s.time;
    s.regionalEncounters!.dailyCount++;
    s.regionalEncounters!.active = { id, nodeId: s.locationId, offeredAt: s.time, stage: 'offered' };
  });
}
function choose(engine: GameEngine, id: string, option: string, waitForText = false) {
  return engine.dispatch({ type: 'CHOOSE', choiceId: `encounter_${id}_${option}`, waitForText });
}
const state = (engine: GameEngine) => engine.store.getState();
const copyState = (engine: GameEngine): GameState => structuredClone(state(engine));

describe('按地区筛选的偶遇', () => {
  it('覆盖五个地区，配置没有重复 ID，所有事件都能无消耗离开', () => {
    expect(REGIONAL_ENCOUNTERS).toHaveLength(16);
    expect(new Set(REGIONAL_ENCOUNTERS.map(e => e.id)).size).toBe(16);
    expect(new Set(REGIONAL_ENCOUNTERS.map(e => e.area)).size).toBe(5);
    for (const def of REGIONAL_ENCOUNTERS) expect(def.options.find(o => o.id === 'leave')).toMatchObject({ minutes: 0, experience: 0 });
  });

  it('按地点、恢复状态、时段和真实天气筛选，不在错误地区出现', () => {
    const engine = make(); const s = copyState(engine);
    s.locationId = 'campus_boulevard'; s.time = 3 * 1440 + 12 * 60;
    expect(encounterEligible(s, reg, encounterById('loose_lamp')!)).toBe(true);
    s.player.flags.campus_restored = true;
    expect(encounterEligible(s, reg, encounterById('loose_lamp')!)).toBe(false);
    s.locationId = 'campus_fountain'; s.player.flags.fountain_bed_fixed = true;
    for (const weather of ['rain', 'fair'] as const) {
      for (let seed = 0; seed < 100; seed++) if (getWeather(seed, s.time) === weather) { s.climate.seed = seed; break; }
      expect(encounterEligible(s, reg, encounterById('herb_trays')!)).toBe(weather === 'rain');
    }
    s.locationId = 'dorm_hall';
    expect(encounterEligible(s, reg, encounterById('herb_trays')!)).toBe(false);
    s.time = 3 * 1440 + 23 * 60;
    expect(encounterEligible(s, reg, encounterById('lost_scarf')!)).toBe(false);
    engine.stop();
  });

  it('诺亚专属偶遇要求清醒、实际在场，昏迷或永久离场时不出现', () => {
    const engine = make(); prepare(engine, 'noah_evening');
    const s = copyState(engine); const def = encounterById('noah_evening')!;
    expect(encounterEligible(s, reg, def)).toBe(true);
    s.npcs.noah.status = 'coma'; expect(encounterEligible(s, reg, def)).toBe(false);
    s.npcs.noah.status = 'normal'; s.npcs.noah.isCompanion = false;
    expect(encounterEligible(s, reg, def)).toBe(false);
    s.npcs.noah.isCompanion = true; s.npcs.noah.permanentlyRemoved = true;
    expect(encounterEligible(s, reg, def)).toBe(false);
    engine.stop();
  });

  it('序章、战斗、关键对白、救人任务和状态危险时不抽签', () => {
    const engine = make();
    const block: Array<(s: GameState) => void> = [
      s => { s.phase = 'prologue'; }, s => { s.player.flags.prologue_completed = false; },
      s => { s.player.flags.horl_intro_open = true; }, s => { s.player.flags.preview_ailin_stage = 'guests'; },
      s => { s.pendingChoiceText = { nodeId: 'dorm_hall', choiceId: 'x' }; },
      s => { s.quests.side_find_noah = { status: 'active', acceptedAt: s.time }; },
      s => { s.stats.hp = 20; }, s => { s.stats.corruption = 70; },
      s => { s.locationId = 'homeward_crossroads'; },
      s => { s.combat = { enemyId: 'x' } as NonNullable<GameState['combat']>; },
    ];
    for (const mutate of block) {
      const s = copyState(engine); mutate(s);
      expect(rollRegionalEncounter(s, reg)).toBeNull(); expect(s.regionalEncounters).toBeUndefined();
    }
    engine.stop();
  });

  it('失败抽取也写入冷却；相同存档继续会得到相同结果，且不改变共享 RNG', () => {
    const engine = make(); const s = copyState(engine); prime(s, false);
    const shared = s.rngState;
    expect(rollRegionalEncounter(s, reg)).toBeNull();
    const snapshot = structuredClone(s);
    expect(s.regionalEncounters!.lastCheckAt).toBe(s.time);
    expect(rollRegionalEncounter(s, reg)).toBeNull(); expect(s).toEqual(snapshot);
    for (const copy of [s, snapshot]) { copy.time += 60; prime(copy); }
    expect(rollRegionalEncounter(s, reg)).toBe('lost_scarf');
    expect(rollRegionalEncounter(snapshot, reg)).toBe('lost_scarf');
    expect(s.regionalEncounters).toEqual(snapshot.regionalEncounters);
    expect(s.rngState).toBe(shared);
    engine.stop();
  });

  it('同一区域每天一次、全局每天两次；读界面不会刷新次数', () => {
    const engine = make(); const s = copyState(engine); prime(s);
    expect(rollRegionalEncounter(s, reg)).toBe('lost_scarf');
    delete s.regionalEncounters!.active; s.time += 120; prime(s);
    expect(rollRegionalEncounter(s, reg)).toBeNull();
    s.locationId = 'oran_avenue'; s.player.flags.homecoming_departed = true;
    expect(rollRegionalEncounter(s, reg)).toBe('cart_wheel');
    delete s.regionalEncounters!.active; s.time += 120; prime(s);
    s.locationId = 'qinghe_station'; s.player.flags.qinghe_arrived = true;
    expect(rollRegionalEncounter(s, reg)).toBeNull();
    expect(s.regionalEncounters!.dailyCount).toBe(2);
    const before = JSON.stringify(state(engine));
    for (let i = 0; i < 5; i++) { engine.currentNode(); engine.choiceViews(); }
    expect(JSON.stringify(state(engine))).toBe(before);
    engine.stop();
  });

  it('可重复小事有三天冷却且最多三次，不可反复刷取物资', () => {
    const engine = make(); const s = copyState(engine);
    s.locationId = 'region_water_room'; s.player.flags.water_valve_fixed = true;
    s.time = 4 * 1440 + 8 * 60; prime(s);
    s.regionalEncounters!.records.shared_kettle = { seen: 1, lastSeenAt: s.time - 1440 };
    expect(rollRegionalEncounter(s, reg)).toBeNull();
    s.time += 3 * 1440; prime(s);
    expect(rollRegionalEncounter(s, reg)).toBe('shared_kettle');
    delete s.regionalEncounters!.active; s.time += 3 * 1440; prime(s);
    expect(rollRegionalEncounter(s, reg)).toBe('shared_kettle');
    delete s.regionalEncounters!.active; s.time += 3 * 1440; prime(s);
    expect(rollRegionalEncounter(s, reg)).toBeNull();
    engine.stop();
  });

  it('选择与等待时间共同决定后续；不帮忙不会凭空出现答谢', () => {
    const engine = make(); const s = copyState(engine);
    s.player.flags.campus_restored = true; prime(s);
    const def = encounterById('scarf_owner')!;
    s.regionalEncounters!.records.lost_scarf = { seen: 1, lastSeenAt: s.time, completedAt: s.time, optionId: 'label' };
    expect(encounterEligible(s, reg, def)).toBe(false);
    s.time += 1440; expect(encounterEligible(s, reg, def)).toBe(true);
    s.regionalEncounters!.records.lost_scarf.optionId = 'leave';
    expect(encounterEligible(s, reg, def)).toBe(false);
    engine.stop();
  });
});

describe('偶遇选择与实际游戏流程', () => {
  it.each(REGIONAL_ENCOUNTERS)('$id 的帮助分支有实际结算，保持主线和关系状态', def => {
    const engine = make(); prepare(engine, def.id);
    const option = def.options[0];
    const partnerships = structuredClone(state(engine).partnerships);
    const completed = Object.fromEntries(Object.entries(state(engine).quests).map(([id, q]) => [id, q.status]));
    const exploration = structuredClone(state(engine).regionIntel);
    expect(choose(engine, def.id, 'open')).toBe(true);
    const xp = readProgression(state(engine)).experience;
    const time = state(engine).time;
    expect(choose(engine, def.id, option.id)).toBe(true);
    expect(state(engine).time).toBe(time + option.minutes);
    expect(readProgression(state(engine)).experience).toBe(xp + option.experience);
    expect(state(engine).regionalEncounters!.records[def.id].optionId).toBe(option.id);
    expect(state(engine).regionalEncounters!.active).toBeUndefined();
    expect(state(engine).partnerships).toEqual(partnerships);
    expect(Object.fromEntries(Object.entries(state(engine).quests).map(([id, q]) => [id, q.status]))).toEqual(completed);
    expect(state(engine).regionIntel).toEqual(exploration);
    engine.stop();
  });

  it.each(REGIONAL_ENCOUNTERS)('$id 能接受、阅读并免费离开，恢复原地点行动', def => {
    const engine = make(); prepare(engine, def.id);
    expect(engine.choiceViews().some(v => v.choice.id === `encounter_${def.id}_open` && v.enabled)).toBe(true);
    expect(choose(engine, def.id, 'open', true)).toBe(true);
    expect(state(engine).regionalEncounters!.active?.stage).toBe('intro');
    expect(engine.currentNode().mapChoicesOnly).toBe(true);
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'dorm_hall' })).toBe(false);
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    const time = state(engine).time;
    const inventory = structuredClone(state(engine).inventory);
    const xp = readProgression(state(engine)).experience;
    expect(choose(engine, def.id, 'leave')).toBe(true);
    expect(state(engine).regionalEncounters!.active).toBeUndefined();
    expect(state(engine).time).toBe(time); expect(state(engine).inventory).toEqual(inventory);
    expect(readProgression(state(engine)).experience).toBe(xp);
    expect(engine.currentNode().mapChoicesOnly).not.toBe(true);
    engine.stop();
  });

  it('条件分支提示与实际扣料一致，结尾读完前不发奖励，重复结算无效', () => {
    const engine = make(); prepare(engine, 'loose_lamp'); choose(engine, 'loose_lamp', 'open');
    const find = () => engine.choiceViews().find(v => v.choice.id === 'encounter_loose_lamp_tie')!;
    expect(find().enabled).toBe(false); expect(find().lockReason).toContain(reg.t(reg.items.get('mat_tape').nameKey));
    expect(choose(engine, 'loose_lamp', 'tie')).toBe(false);
    engine.effects.dispatchOne({ type: 'addItem', itemId: 'mat_tape', count: 1 });
    expect(find().enabled).toBe(true);
    const badges = deriveEffectBadges(engine.getChoiceEffects(find().choice), reg).map(b => b.text).join(' ');
    expect(badges).toContain('5'); expect(badges).toContain(reg.t(reg.items.get('mat_tape').nameKey));
    const wire = getAccessibleItemCount(state(engine), 'mat_wire');
    expect(choose(engine, 'loose_lamp', 'tie', true)).toBe(true);
    expect(getAccessibleItemCount(state(engine), 'mat_tape')).toBe(0);
    expect(getAccessibleItemCount(state(engine), 'mat_wire')).toBe(wire);
    expect(choose(engine, 'loose_lamp', 'tie', true)).toBe(false);
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(getAccessibleItemCount(state(engine), 'mat_wire')).toBe(wire + 2);
    const done = structuredClone(state(engine));
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    engine.effects.dispatchOne({ type: 'regionalEncounter', id: 'loose_lamp', action: 'finish' });
    expect(state(engine)).toEqual(done);
    engine.stop();
  });

  it('机会只在当前位置短暂保留，忽略可以直接走；接受后不能借地图跳过', () => {
    const engine = make(); prepare(engine, 'lost_scarf');
    expect(engine.currentNode().mapChoicesOnly).not.toBe(true);
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'region_water_room' })).toBe(true);
    expect(state(engine).regionalEncounters!.active).toBeUndefined();
    prepare(engine, 'lost_scarf');
    engine.store.mutate(s => { s.time += ENCOUNTER_RULES.offerMinutes; });
    expect(choose(engine, 'lost_scarf', 'open')).toBe(false);
    engine.stop();
  });

  it('真实移动和耗时日常行动会抽取，失败移动和原地刷界面不抽取', () => {
    const engine = make();
    engine.store.mutate(s => { s.locationId = 'region_water_room'; prime(s); });
    const before = structuredClone(state(engine).regionalEncounters);
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'magic_tower' })).toBe(false);
    expect(state(engine).regionalEncounters).toEqual(before);
    expect(engine.dispatch({ type: 'WORLD_MAP_PATH_TRAVEL', targetNodeId: 'dorm_hall' })).toBe(true);
    expect(state(engine).regionalEncounters!.active?.id).toBe('lost_scarf');
    engine.store.mutate(s => {
      s.locationId = 'poplar_library'; s.player.flags.family_reunited = s.player.flags.homecoming_arrived = true;
      s.time += 1440; delete s.regionalEncounters; prime(s);
    });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hc_wait' })).toBe(true);
    expect(state(engine).regionalEncounters!.active?.id).toBe('damp_register');
    engine.stop();
  });

  it('手动、自动存档保存开场和结尾状态，加载不重抽，奖励只结算一次；旧档可用', () => {
    const engine = make(); prepare(engine, 'loose_lamp'); choose(engine, 'loose_lamp', 'open', true);
    for (const slot of ['manual_1', 'auto']) engine.saves.save(slot, state(engine));
    for (const slot of ['manual_1', 'auto']) {
      const data = engine.saves.load(slot);
      engine.dispatch({ type: 'LOAD_SLOT', slotId: slot });
      expect(state(engine).regionalEncounters).toEqual(data.regionalEncounters);
      expect(state(engine).pendingChoiceText?.choiceId).toBe('encounter_loose_lamp_open');
    }
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    choose(engine, 'loose_lamp', 'brace', true);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_2' });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_2' });
    expect(state(engine).regionalEncounters!.active).toMatchObject({ stage: 'result', optionId: 'brace' });
    const before = getAccessibleItemCount(state(engine), 'mat_wire');
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(getAccessibleItemCount(state(engine), 'mat_wire')).toBe(before + 1);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_3' });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_3' });
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(getAccessibleItemCount(state(engine), 'mat_wire')).toBe(before + 1);
    const old = copyState(engine); delete old.regionalEncounters;
    expect(GameStateSchema.safeParse(old).success).toBe(true);
    engine.stop();
  });
});
