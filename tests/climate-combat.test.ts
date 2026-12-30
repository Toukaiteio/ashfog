import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { RNG } from '../src/core/RNG';
import { applyColdDamage, getColdDamageMultiplier } from '../src/core/climate';
import { buildExploreDeck, EXPLORE_CARD_POOL } from '../src/core/exploration/ExploreDeckEngine';
import { ARCHETYPE_SPELLS } from '../src/core/systems/config';
import { buildDeckV2, buildStoryDeck, cardById } from '../src/core/systems/deckEngineV2';

type DamageAction = 'attack' | 'dispel_pulse' | 'micro_bolt' | 'glimmer_bolt';

const reg = createContentRegistry('zh-CN');
const engines: GameEngine[] = [];
const damageActions: DamageAction[] = ['attack', 'dispel_pulse', 'micro_bolt', 'glimmer_bolt'];
const thermalCases = [
  { temperature: 36.6, multiplier: 1, rounded: [8, 9, 10, 11] },
  { temperature: 36.2, multiplier: 1, rounded: [8, 9, 10, 11] },
  { temperature: 35.9, multiplier: 0.95, rounded: [8, 9, 10, 10] },
  { temperature: 35.6, multiplier: 0.9, rounded: [7, 8, 9, 10] },
];

function makeEngine(temperature = 36.6) {
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engines.push(engine);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.locationId = 'dorm_outskirts';
    s.time = 12 * 60;
    s.player.flags.prologue_completed = true;
    s.climate = { seed: 33, bodyTemperatureC: temperature };
    s.equipment = {};
    s.partyMembers = [];
    s.learnedSpells = ['glimmer_bolt'];
    s.player.flags.spell_dispel_pulse = true;
    s.archetypeSlots = { actives: ['micro_bolt', 'dispel_pulse'], passive: '' };
    s.stats.hp = 80;
    s.stats.aether = 80;
    s.stats.corruption = 0;
  });
  return engine;
}

function startCombat(engine: GameEngine) {
  engine.combat.start('feral_dog');
  engine.store.mutate((s) => {
    const c = s.combat!;
    c.hp = 200;
    c.maxHp = 200;
    c.poise = 4;
    c.maxPoise = 4;
    c.distance = 'far';
    c.intent = { kind: 'attack', label: '固定攻击', damage: 7, corruption: 0 };
    c.corruptionOnHit = 0;
  });
  const next = vi.fn(() => 0.5);
  engine.rng.next = next;
  return next;
}

function performDamage(engine: GameEngine, action: DamageAction): boolean {
  return action === 'attack'
    ? engine.combat.performAction('attack')
    : engine.combat.performAction('spell', { spellId: action });
}

afterEach(() => {
  for (const engine of engines.splice(0)) engine.stop();
  vi.restoreAllMocks();
});

describe('低温战斗伤害', () => {
  it.each(thermalCases)('$temperature°C：普攻 8..11 正常四舍五入，不强制至少减伤 1 点', ({ temperature, multiplier, rounded }) => {
    for (let i = 0; i < rounded.length; i++) {
      const engine = makeEngine(temperature);
      const next = startCombat(engine);
      next.mockReturnValue((i + 0.25) / 4);
      expect(getColdDamageMultiplier(engine.store.getState())).toBe(multiplier);
      expect(applyColdDamage(engine.store.getState(), 8 + i)).toBe(rounded[i]);
      expect(performDamage(engine, 'attack')).toBe(true);
      expect(engine.store.getState().combat!.hp).toBe(200 - rounded[i]);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });

  it('正伤害最少 1 点，零和负伤害不凭空变成命中', () => {
    const engine = makeEngine(35.6);
    const state = engine.store.getState();
    expect(applyColdDamage(state, 1)).toBe(1);
    expect(applyColdDamage(state, 0)).toBe(0);
    expect(applyColdDamage(state, -1)).toBe(0);
  });

  it.each(damageActions)('%s 在三个伤害路径及旧别名只结算一次低温倍率，耗蓝、敌伤与随机次数不变', (action) => {
    for (const { temperature, multiplier } of thermalCases) {
      const engine = makeEngine(temperature);
      const next = startCombat(engine);
      const baseDamage = action === 'attack' ? 10 : action === 'dispel_pulse' ? 12 : 22;
      expect(performDamage(engine, action)).toBe(true);
      const s = engine.store.getState();
      expect(s.combat!.hp).toBe(200 - Math.round(baseDamage * multiplier));
      expect(s.stats.hp).toBe(73);
      const spellId = action === 'glimmer_bolt' ? 'micro_bolt' : action;
      const cost = action === 'attack' ? 0 : ARCHETYPE_SPELLS.find((spell) => spell.id === spellId)!.mpCost;
      expect(s.stats.aether).toBe(80 - cost);
      expect(s.combat!.poise).toBe(action === 'attack' ? 4 : action === 'dispel_pulse' ? 2 : 3);
      expect(s.combat!.round).toBe(2);
      expect(next).toHaveBeenCalledTimes(1); // 仅伤害掷骰；拉开距离的下一轮近战意图不掷骰。
    }
  });

  it.each(damageActions)('%s 在序章门槛前不受低温伤害惩罚', (action) => {
    const engine = makeEngine(35.6);
    startCombat(engine);
    engine.store.mutate((s) => {
      // 灾变后仍可能处于 world，但尚未完成序章。
      s.player.flags.prologue_completed = false;
    });
    expect(getColdDamageMultiplier(engine.store.getState())).toBe(1);
    expect(performDamage(engine, action)).toBe(true);
    const damage = action === 'attack' ? 10 : action === 'dispel_pulse' ? 12 : 22;
    expect(engine.store.getState().combat!.hp).toBe(200 - damage);
  });

  it.each([
    { action: 'attack', damage: 13 },
    { action: 'dispel_pulse', damage: 15 },
    { action: 'micro_bolt', damage: 30 },
    { action: 'glimmer_bolt', damage: 30 },
  ] as const)('$action 的解析/雾蚀克制/既有失衡加成先取整，之后只乘一次 0.9', ({ action, damage }) => {
    const engine = makeEngine(35.6);
    const next = startCombat(engine);
    engine.store.mutate((s) => {
      s.enemyAnalysis.feral_dog = { enemyId: 'feral_dog', encounters: 8, defeats: 0, clueCount: 0 };
      s.combat!.staggered = true;
      s.combat!.intent = { kind: 'staggered', label: '固定失衡' };
    });
    expect(performDamage(engine, action)).toBe(true);
    expect(engine.store.getState().combat!.hp).toBe(200 - damage);
    expect(engine.store.getState().stats.hp).toBe(80);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each([
    { action: 'dispel_pulse', damage: 11 },
    { action: 'micro_bolt', damage: 26 },
  ] as const)('$action 保持本次破防与失衡加成的原有结算先后', ({ action, damage }) => {
    const engine = makeEngine(35.6);
    startCombat(engine);
    engine.store.mutate((s) => { s.combat!.poise = 1; });
    expect(performDamage(engine, action)).toBe(true);
    const s = engine.store.getState();
    expect(s.combat!.hp).toBe(200 - damage);
    expect(s.combat!.poise).toBe(0);
    expect(s.combat!.staggered).toBe(true);
    expect(s.stats.hp).toBe(80);
  });

  it.each(['mana', 'distract'] as const)('极冷下诺亚 %s 援护不减效果、不伤敌、不推进回合或增加随机调用', (kind) => {
    const engine = makeEngine(35.6);
    const next = startCombat(engine);
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
    ]);
    engine.store.mutate((s) => { s.combat!.noahSupportCooldown = 0; s.stats.aether = 20; });
    expect(engine.combat.noahSupport(kind)).toBe(true);
    const s = engine.store.getState();
    expect(s.stats.hp).toBe(80);
    expect(s.stats.aether).toBe(kind === 'mana' ? 30 : 20);
    expect(s.combat).toMatchObject({
      hp: 200, round: 1, fogCounter: 0, noahSupportCooldown: 3, noahSupported: true,
      poise: kind === 'distract' ? 3 : 4,
    });
    expect(s.climate.bodyTemperatureC).toBe(35.6);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('废弃的纯寒冷事件不再生成', () => {
  it.each([12, 22])('%s 时破损外套也不能随机抽到 V2 或旧版寒雾卡，保留事件定义与征兆剧情', (hour) => {
    const engine = makeEngine();
    engine.store.mutate((s) => {
      s.time = hour * 60;
      s.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 1, maxDurability: 60 };
      s.exploreCardCooldowns = { common_chill_leak: 1 };
    });
    const state = engine.store.getState();
    for (let seed = 1; seed <= 64; seed++) {
      const v2Rng = new RNG(seed);
      const deck = buildDeckV2('dorm_outskirts', state, () => v2Rng.next(), 'normal');
      expect([deck.currentCardId, ...deck.queue]).not.toContain('common_chill_leak');
      const legacyRng = new RNG(seed);
      expect(buildExploreDeck('dorm_outskirts', state.time, () => legacyRng.next(), state)).not.toContain('deck_chill');
    }
    expect(cardById('common_chill_leak')?.title).toBe('破口渗入的寒雾');
    expect(EXPLORE_CARD_POOL.dorm_outskirts.some((card) => card.id === 'deck_chill')).toBe(true);
    const story = buildStoryDeck(['common_chill_leak', 'evac_omen_frost'], state);
    expect(story.currentCardId).toBe('evac_omen_frost');
    expect(story.queue).toEqual([]);
  });

  it('连锁塞牌只跳过废弃寒雾卡，不影响其他追踪卡', () => {
    const engine = makeEngine();
    const card = cardById('common_fog_wall')!;
    engine.store.mutate((s) => { s.exploreDeckV2 = buildStoryDeck([card.id], s); });
    vi.spyOn(engine.deckEngineV2, 'currentCard').mockReturnValue({
      ...card,
      choices: [{
        id: 'inject_probe', label: '测试连锁', previewTags: [],
        effects: { resultText: '测试结算', injectCardIds: ['common_chill_leak', 'common_chase_shadow'] },
      }],
    });
    const next = vi.fn(() => 0.5);
    engine.rng.next = next;
    expect(engine.deckEngineV2.choose('inject_probe')).toBe(true);
    expect(engine.store.getState().exploreDeckV2!.queue).toEqual(['common_chase_shadow']);
    expect(engine.store.getState().exploreDeckV2!.injected).toEqual(['common_chase_shadow']);
    expect(next).not.toHaveBeenCalled();
  });
});
