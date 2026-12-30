import { afterEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, GameStateSchema, MemoryStorageAdapter, SaveManager, createDefaultEquipment, getClothingProtection } from '../src/core';
import type { GameState } from '../src/core';
import {
  CLIMATE_RULES, advanceClimate, createClimateState, getClimateView, getThermalExposure, getThermalStage, getWeather,
} from '../src/core/climate';

const reg = createContentRegistry('zh-CN');
const engines: GameEngine[] = [];

function setup() {
  const saves = new SaveManager(new MemoryStorageAdapter(), reg);
  const engine = new GameEngine(reg, saves);
  engines.push(engine);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 42 });
  engine.store.mutate((s) => {
    s.player.flags.prologue_completed = true;
    s.phase = 'world';
    s.locationId = 'dorm_outskirts';
    s.time = 12 * 60;
    s.equipment = createDefaultEquipment();
  });
  return { engine, saves, state: structuredClone<GameState>(engine.store.getState()) };
}

afterEach(() => {
  for (const engine of engines.splice(0)) engine.stop();
});

/** 与时间钩子一致，传给气候模型的时钟是每段的终点。 */
function elapsed(start: GameState, ...segments: number[]): GameState {
  const state = structuredClone(start);
  for (const minutes of segments) {
    state.time += minutes;
    state.climate = advanceClimate(reg, state, minutes);
  }
  return state;
}

describe('天气、气温与衣着防护', () => {
  it('天气按种子和六小时时段确定，查看和跨时段计算不消耗引擎随机数', () => {
    const { engine, state } = setup();
    const rng = engine.rng.getState();
    const { seed } = state.climate;
    expect(state.climate).toEqual(createClimateState(42));
    expect(CLIMATE_RULES.weatherPeriodMinutes).toBe(360);
    const kinds = new Set<string>();
    for (let at = 0; at < 360 * 128; at += 360) {
      const weather = getWeather(seed, at);
      kinds.add(weather);
      expect(getWeather(seed, at + 359)).toBe(weather);
      expect(getClimateView(reg, { ...state, time: at }).weather).toBe(weather);
    }
    expect(kinds).toEqual(new Set(['fair', 'overcast', 'rain', 'wind']));
    expect(getClimateView(reg, state).outdoorTemperatureC).toBeGreaterThan(getClimateView(reg, { ...state, time: 4 * 60 }).outdoorTemperatureC);
    const before = structuredClone(state);
    elapsed(state, 720);
    expect(state).toEqual(before);
    expect(engine.rng.getState()).toBe(rng);
  });

  it('校服三件足够，外套和耐久只增加余量，破损不消除遮蔽', () => {
    const { state } = setup();
    const full = getClothingProtection(reg, state);
    expect(full).toMatchObject({ coverage: 1, sufficient: true, missingAreas: [] });
    state.equipment.outerwear!.durability = 25;
    state.equipment.top!.durability = 60;
    state.equipment.bottom!.durability = 55;
    state.equipment.shoes!.durability = 80;
    expect(elapsed(state, 1440).climate).toEqual(state.climate);
    delete state.equipment.outerwear;
    const basic = getClothingProtection(reg, state);
    expect(basic.sufficient).toBe(true);
    expect(basic.insulation).toBeLessThan(full.insulation);
    for (const item of Object.values(state.equipment)) if (item) item.durability = 0;
    const broken = getClothingProtection(reg, state);
    expect(broken.sufficient).toBe(true);
    expect(broken.insulation).toBeLessThan(basic.insulation);
    expect(elapsed(state, 7 * 1440).climate).toEqual(state.climate);
    expect(reg.items.tryGet('spare_coat')?.clothing?.covers).toEqual(['torso']);
  });

  it('重叠覆盖和背包中的衣物不填补缺口；少穿一件比全身缺衣降温慢', () => {
    const { state } = setup();
    delete state.equipment.bottom;
    state.inventory.equip_uniform_pants = 1;
    const partial = getClothingProtection(reg, state);
    expect(partial.missingAreas).toEqual(['legs']);
    expect(partial.coverage).toBeCloseTo(0.55);
    const withCoat = elapsed(state, 60).climate.bodyTemperatureC;
    delete state.equipment.outerwear;
    const withoutCoat = elapsed(state, 60).climate.bodyTemperatureC;
    state.equipment = {};
    expect(getClothingProtection(reg, state).coverage).toBe(0);
    expect(withCoat).toBeLessThan(state.climate.bodyTemperatureC);
    expect(withCoat).toBeGreaterThan(withoutCoat);
    expect(withoutCoat).toBeGreaterThan(elapsed(state, 60).climate.bodyTemperatureC);
  });

  it('体温缓慢分档并封底，穿回衣物和进入室内可自然恢复', () => {
    const { state } = setup();
    state.equipment = {};
    const stage = (minutes: number) => getThermalStage(elapsed(state, minutes).climate.bodyTemperatureC);
    expect(stage(15)).toBe('normal');
    expect(stage(55)).toBe('chilly');
    expect(stage(100)).toBe('cold');
    const cold = elapsed(state, 30 * 1440);
    expect(cold.climate.bodyTemperatureC).toBe(CLIMATE_RULES.minTemperatureC);
    expect(getClimateView(reg, cold)).toMatchObject({ stage: 'very_cold', damageMultiplier: 0.9 });
    const dressed = { ...cold, equipment: createDefaultEquipment() };
    const indoors = { ...cold, locationId: 'dorm_hub', dormLampFuelHours: 0 };
    expect(getThermalExposure({ ...indoors, locationId: 'region_rooftop' })).toBe('outdoor');
    expect(getThermalExposure({ ...indoors, locationId: 'region_back_lot' })).toBe('outdoor');
    expect(getThermalExposure(indoors)).toBe('indoor');
    expect(elapsed(dressed, 15).climate.bodyTemperatureC).toBeGreaterThan(cold.climate.bodyTemperatureC);
    expect(elapsed(indoors, 15).climate.bodyTemperatureC).toBeGreaterThan(elapsed(dressed, 15).climate.bodyTemperatureC);
    expect(elapsed(indoors, 480).climate).toEqual(state.climate);
  });

  it('跨小时、天气段与午夜时，一次推进与分段推进一致且未触底', () => {
    const { state } = setup();
    state.time = 17 * 60 + 41;
    delete state.equipment.shoes;
    const single = elapsed(state, 480);
    const split = elapsed(state, 18.5, 0.5, 135, 225, 101);
    expect(single.time).toBe(split.time);
    expect(single.climate.bodyTemperatureC).toBeGreaterThan(CLIMATE_RULES.minTemperatureC);
    expect(single.climate.bodyTemperatureC).toBeLessThan(state.climate.bodyTemperatureC);
    expect(single.climate.bodyTemperatureC).toBeCloseTo(split.climate.bodyTemperatureC, 8);
    expect(advanceClimate(reg, state, 0)).toEqual(state.climate);
    expect(advanceClimate(reg, state, -60)).toEqual(state.climate);
  });
});

describe('气候与游戏时钟、存档', () => {
  it('保护序章跳时；正常推进只结算一次，不扣血或增加消耗，不生成受寒 Buff', () => {
    const { engine } = setup();
    engine.store.mutate((s) => { s.equipment = {}; s.player.flags.prologue_completed = false; });
    engine.effects.dispatch([{ type: 'setTime', minutes: 1440 + 860 }]);
    const s = engine.store.getState();
    expect(s.climate.bodyTemperatureC).toBe(36.6);
    engine.effects.dispatch([{ type: 'setFlag', key: 'prologue_completed', value: true }]);
    const { hp, hunger, thirst } = s.stats;
    const before = structuredClone(s);
    const deltas: number[] = [];
    const off = engine.bus.on('TIME_ADVANCED', ({ delta }) => { deltas.push(delta); });
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 120 }]);
    off();
    expect(deltas).toEqual([120]);
    expect(engine.store.getState().climate).toEqual(elapsed(before, 120).climate);
    expect(engine.store.getState().climate.bodyTemperatureC).toBeLessThan(36.3);
    expect(s.stats).toMatchObject({ hp, hunger, thirst });
    expect(s.buffs).toEqual(before.buffs);
    const temperature = s.climate.bodyTemperatureC;
    engine.effects.dispatch([{ type: 'setTime', minutes: s.time - 30 }]);
    expect(s.climate.bodyTemperatureC).toBe(temperature);
  });

  it('换装不推进或重置体温，读档原样还原，回寝室过夜后恢复', () => {
    const { engine, saves } = setup();
    engine.store.mutate((s) => { s.climate.bodyTemperatureC = 35.89; });
    const before = structuredClone(engine.store.getState());
    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'outerwear' })).toBe(true);
    expect(engine.dispatch({ type: 'EQUIP_ITEM', itemId: 'equip_uniform_coat' })).toBe(true);
    const state = engine.store.getState();
    expect(state.climate).toEqual(before.climate);
    expect(state.time).toBe(before.time);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const saved = saves.load('manual_1');
    expect(saved.climate).toEqual(before.climate);
    expect(GameStateSchema.safeParse({ ...saved, climate: undefined }).success).toBe(false);
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 180 }]);
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(getClimateView(reg, engine.store.getState())).toEqual(getClimateView(reg, saved));
    engine.store.mutate((s) => { s.locationId = 'dorm_hub'; s.equipment = {}; s.dormLampFuelHours = 0; });
    engine.effects.dispatch([{ type: 'sleepUntilMorning' }]);
    expect(engine.store.getState().climate.bodyTemperatureC).toBe(36.6);
  });
});
