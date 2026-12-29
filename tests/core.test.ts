import { describe, expect, it } from 'vitest';
import { EventBus, evaluateCondition, EffectDispatcher, StateStore, RNG } from '../src/core';
import { createClimateState } from '../src/core/climate';
import type { Condition, GameState } from '../src/core';

function sampleState(): GameState {
  return {
    schemaVersion: 1,
    runId: 't',
    rngState: 42,
    climate: createClimateState(42),
    phase: 'prologue',
    locationId: 'prologue_departure',
    time: 0,
    player: { name: '旅人', gender: 'male', flags: {} },
    stats: { corruption: 40, hp: 80, aether: 50 },
    inventory: { ember_stone: 1 },
    tags: ['cracked_lamp'],
    flags: {},
    unlockedHud: { time: true, environment: true, objective: true, inventory: true, survival: true, vitals: true, npc: true, map: true },
    objectiveKey: null,
    npcs: {},
    codex: { entries: {} },
    achievements: {},
    quests: {},
    buffs: [],
    dormLampFuelHours: 72,
    noahCorruption: 0,
    storage: {},
    learnedSpells: [],
    regionIntel: {},
    combat: null,
    exploreDeck: null,
    exploreDeckV2: null,
    archetypeSlots: { actives: ['micro_bolt', ''], passive: '' },
    npcDynamic: { lastRefreshDay: 0, linaDemandIds: [], linaOfferIds: [], veraEmergencyCooldownUntilDay: 0, hallScoutingByRegion: {}, hallTrialPassed: false },
    enemyAnalysis: {},
    loreFragments: [],
    vigilLight: null,
    locationCards: {},
    equipment: {},
    bagContents: {},
    triggeredOnce: [],
    visitedNodes: [],
    log: [],
    logSeq: 0,
  };
}

describe('EventBus 解耦能力', () => {
  it('支持 on / once / off 与优先级排序', () => {
    const bus = new EventBus();
    const order: string[] = [];
    const lowHandler = () => order.push('low');
    const off = bus.on('STAT_CHANGED', lowHandler, { priority: 1 });
    const highMain = () => order.push('high');
    bus.on('STAT_CHANGED', highMain, { priority: 10 });
    bus.once('STAT_CHANGED', () => order.push('once'), { priority: 5 });

    bus.emit('STAT_CHANGED', { stat: 'hp', before: 10, after: 20, delta: 10 });
    bus.emit('STAT_CHANGED', { stat: 'hp', before: 20, after: 30, delta: 10 });

    expect(order).toEqual(['high', 'once', 'low', 'high', 'low']);
    off();
    bus.emit('STAT_CHANGED', { stat: 'hp', before: 30, after: 40, delta: 10 });
    expect(order.filter((x) => x === 'low')).toHaveLength(2);

    const highHandler = () => order.push('high');
    bus.on('STAT_CHANGED', highHandler);
    bus.off('STAT_CHANGED', highHandler);
    bus.off('STAT_CHANGED', highMain);
    const lenBefore = order.length;
    bus.emit('STAT_CHANGED', { stat: 'hp', before: 40, after: 50, delta: 10 });
    expect(order.length).toBe(lenBefore);
  });

  it('拦截器可修改负载或取消分发', () => {
    const bus = new EventBus();
    const seen: number[] = [];
    bus.use((ctx) => {
      if (ctx.type === 'TIME_ADVANCED') ctx.payload.delta = 99;
    });
    bus.use((ctx) => {
      if (ctx.type === 'TIME_ADVANCED' && ctx.payload.total === 666) ctx.cancel();
    });
    bus.on('TIME_ADVANCED', (p) => seen.push(p.delta));
    bus.emit('TIME_ADVANCED', { delta: 5, total: 5 });
    expect(seen).toEqual([99]);
    const cancelled = bus.emit('TIME_ADVANCED', { delta: 1, total: 666 });
    expect(cancelled).toBe(false);
    expect(seen).toEqual([99]);
  });
});

describe('ConditionEvaluator 条件表达式', () => {
  it('支持 all / any / not / stat / hasTag / hasItem / event', () => {
    const s = sampleState();
    const cond: Condition = {
      all: [
        { stat: 'corruption', op: 'gte', value: 40 },
        { hasTag: 'cracked_lamp' },
        { hasItem: 'ember_stone', count: 1 },
        { not: { hasTag: 'mild_corrosion' } },
        { any: [{ stat: 'hp', op: 'lt', value: 10 }, { phase: 'prologue' }] },
      ],
    };
    expect(evaluateCondition(cond, { state: s })).toBe(true);

    const evCond: Condition = { event: { path: 'delta', op: 'gt', value: 5 } };
    expect(evaluateCondition(evCond, { state: s, event: { type: 'CORRUPTION_CHANGED', payload: { before: 10, after: 20, delta: 10 } } })).toBe(true);
    expect(evaluateCondition(evCond, { state: s, event: { type: 'CORRUPTION_CHANGED', payload: { before: 10, after: 12, delta: 2 } } })).toBe(false);
  });
});

describe('EffectDispatcher 与 RNG 可复现', () => {
  it('属性夹取 min/max、发出标准事件，且种子 RNG 序列一致', () => {
    const store = new StateStore(sampleState());
    const bus = new EventBus();
    const reg = {
      stats: { tryGet: () => ({ min: 0, max: 100 }) },
      items: { tryGet: () => undefined },
      tags: { tryGet: () => undefined },
      nodes: { tryGet: () => undefined },
    } as never;
    const rng1 = new RNG(123);
    const rng2 = new RNG(123);
    const logs: string[] = [];
    const effects = new EffectDispatcher({
      store, bus, reg, rng: rng1,
      appendLog: (key) => { logs.push(key); return {} as never; },
    });
    const statEvents: number[] = [];
    bus.on('STAT_CHANGED', (e) => statEvents.push(e.after));

    effects.dispatch([
      { type: 'modifyStat', target: 'corruption', delta: 90 },
      { type: 'modifyStat', target: 'corruption', delta: 8, variance: 3 },
    ]);
    expect(store.getState().stats.corruption).toBe(100); // 被 max 100 夹取
    // 第二次夹取后数值未变化，不再派发 STAT_CHANGED。
    expect(statEvents).toEqual([100]);
    void rng2;
    void logs;

    const a = new RNG(777);
    const b = new RNG(777);
    expect([a.int(0, 10), a.int(0, 10), a.next()]).toEqual([b.int(0, 10), b.int(0, 10), b.next()]);
  });
});
