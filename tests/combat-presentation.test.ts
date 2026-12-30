import { describe, expect, it, vi } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import type { Command, CombatFeedback, CombatPresentationSequence, EventPayloadMap } from '../src/core';
import { buildDeckV2 } from '../src/core/systems/deckEngineV2';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  return { engine, reg };
}

/** 固定敌方预告与装备，只在原有伤害/意图掷骰位置返回 0.5。 */
function startCombat(engine: GameEngine) {
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.locationId = 'dorm_outskirts';
    s.time = 12 * 60;
    s.partyMembers = [];
    s.equipment = {};
    s.learnedSpells = ['glimmer_bolt'];
    s.archetypeSlots = { actives: ['micro_bolt', ''], passive: '' };
    s.stats.hp = 80;
    s.stats.aether = 40;
    s.stats.corruption = 0;
  });
  engine.effects.dispatch([{ type: 'startCombat', enemyId: 'feral_dog' }]);
  engine.store.mutate((s) => {
    const c = s.combat!;
    c.hp = 100;
    c.maxHp = 100;
    c.distance = 'close';
    c.corruptionOnHit = 0;
    c.intent = { kind: 'attack', label: '固定攻击预告', damage: 7, corruption: 0 };
    // 不让测试中对实时数组的改写污染注册表共享的敌人定义。
    c.traitKeys = [...c.traitKeys];
  });
  const next = vi.fn(() => 0.5);
  engine.rng.next = next;
  return next;
}

function addNoah(engine: GameEngine) {
  engine.effects.dispatch([
    { type: 'setNpcMet', npcId: 'noah', met: true },
    { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
    { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
  ]);
  engine.store.mutate((s) => { s.combat!.noahSupportCooldown = 0; });
}

function watchPresentation(engine: GameEngine) {
  const started: EventPayloadMap['COMBAT_PRESENTATION_STARTED'][] = [];
  const ready: CombatPresentationSequence[] = [];
  const cancelled: EventPayloadMap['COMBAT_PRESENTATION_CANCELLED'][] = [];
  const turns: EventPayloadMap['COMBAT_TURN'][] = [];
  const ended: EventPayloadMap['COMBAT_ENDED'][] = [];
  const feedback: CombatFeedback[] = [];
  const events: string[] = [];
  const playback: string[] = [];
  engine.bus.on('COMBAT_PRESENTATION_STARTED', (payload) => { started.push(payload); events.push('started'); });
  engine.bus.on('COMBAT_PRESENTATION_READY', (payload) => { ready.push(payload); events.push('ready'); });
  engine.bus.on('COMBAT_PRESENTATION_CANCELLED', (payload) => { cancelled.push(payload); events.push('cancelled'); });
  engine.bus.on('COMBAT_TURN', (payload) => { turns.push(payload); events.push('turn'); });
  engine.bus.on('COMBAT_ENDED', (payload) => { ended.push(payload); events.push('ended'); });
  engine.bus.on('COMBAT_FEEDBACK', (payload) => { feedback.push(payload); events.push('feedback'); });
  engine.bus.on('COMBAT_PLAYBACK_CHANGED', () => { playback.push('changed'); });
  engine.bus.on('COMBAT_PLAYBACK_CUE', () => { playback.push('cue'); });
  return { started, ready, cancelled, turns, ended, feedback, events, playback };
}

describe('核心战斗演出记录（同步结算）', () => {
  it('attack 在真实边界依次记录玩家伤害、敌方伤害与回合收尾，不增加掷骰或改变原事件', () => {
    const { engine, reg } = makeEngine();
    const next = startCombat(engine);
    const seen = watchPresentation(engine);
    const off = engine.store.subscribe(() => { seen.events.push('mutate'); });
    engine.bus.on('COMBAT_PRESENTATION_STARTED', ({ before }) => {
      expect(engine.store.getState().combat!.hp).toBe(100);
      expect(before.stats.hp).toBe(80);
    });

    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    off();
    expect(seen.ready).toHaveLength(1);
    const sequence = seen.ready[0];
    expect(sequence.id).toBe(seen.started[0].id);
    expect(sequence.action).toEqual({ kind: 'attack' });
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'enemy', 'roundEnd']);
    const [player, enemy, roundEnd] = sequence.steps;
    expect([player.before.combat.hp, player.after.combat.hp]).toEqual([100, 90]);
    expect([player.before.stats.hp, player.after.stats.hp]).toEqual([80, 80]);
    expect([enemy.before.stats.hp, enemy.after.stats.hp]).toEqual([80, 73]);
    expect([enemy.before.combat.hp, enemy.after.combat.hp]).toEqual([90, 90]);
    expect([roundEnd.before.combat.round, roundEnd.after.combat.round]).toEqual([1, 2]);
    expect([roundEnd.before.combat.fogCounter, roundEnd.after.combat.fogCounter]).toEqual([0, 1]);
    expect(roundEnd.after.stats.hp).toBe(73);
    expect(player.logs).toEqual([reg.t('explore.combat.log_attack', { damage: 10 })]);
    expect(enemy.logs).toEqual([reg.t('explore.combat.log_enemy_hit', { name: reg.t(player.before.combat.nameKey), damage: 7 })]);
    expect(roundEnd.logs).toEqual([]);
    expect(player.feedback).toEqual([{ shake: 'enemy', float: '-10', sound: 'combat_hit' }]);
    expect(enemy.feedback).toEqual([{ shake: 'player', float: '-7', sound: 'combat_hit' }]);
    expect(sequence.steps.flatMap((step) => step.feedback)).toEqual(seen.feedback);
    expect(seen.turns).toEqual([{ round: 2, log: [...player.logs, ...enemy.logs] }]);
    expect(seen.ended).toEqual([]);
    expect(seen.cancelled).toEqual([]);
    expect(seen.events[0]).toBe('started');
    expect(seen.events[seen.events.length - 1]).toBe('ready');
    expect(seen.playback).toEqual([]); // 核心只声明 UI 播放事件，不发布它们。
    expect(next).toHaveBeenCalledTimes(2); // 原有平 A 伤害 + 下回合意图。
  });

  it('START、sequence.before 与每步深复制战斗、装备容器及体温/时间/Buff/环境门槛，不受后续原地改写影响', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.inventory.bandage = 2;
      s.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 60, maxDurability: 60 };
      s.equipment.backpack = { itemId: 'equip_noah_bag', durability: 100, maxDurability: 100, contents: { bandage: 2 } };
      s.climate = { seed: 33, bodyTemperatureC: 36.6 };
      s.buffs = [{ id: 'snapshot_probe', appliedAt: s.time, expiresAt: s.time + 60 }];
      s.player.flags.combat_snapshot_probe = 'before';
    });
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    const sequence = seen.ready[0];
    const snapshots = [seen.started[0].before, sequence.before, ...sequence.steps.flatMap((step) => [step.before, step.after])];
    const saved = structuredClone(snapshots);
    expect(sequence.steps[0].after).not.toBe(sequence.steps[1].before);
    expect(sequence.steps[0].after.combat.intent).not.toBe(sequence.steps[1].before.combat.intent);
    expect(sequence.steps[0].after.equipment.backpack?.contents).not.toBe(sequence.steps[1].before.equipment.backpack?.contents);
    expect(sequence.steps[0].after.climate).not.toBe(sequence.steps[1].before.climate);
    expect(sequence.steps[0].after.buffs[0]).not.toBe(sequence.steps[1].before.buffs[0]);
    expect(sequence.steps[0].after.player.flags).not.toBe(sequence.steps[1].before.player.flags);
    expect(sequence.steps[0].after.unlockedHud).not.toBe(sequence.steps[1].before.unlockedHud);

    engine.store.mutate((s) => {
      s.combat!.hp = 1;
      s.combat!.intent!.label = '后续原地改写';
      s.combat!.traitKeys.push('新特性');
      s.combat!.log.push('后续日志');
      s.stats.hp = 1;
      s.equipment.outerwear!.durability = 1;
      s.equipment.backpack!.contents!.bandage = 99;
      s.inventory.bandage = 99;
      s.climate.seed = 99;
      s.climate.bodyTemperatureC = 35.6;
      s.time += 100;
      s.buffs[0].expiresAt = s.time;
      s.buffs.push({ id: 'later_probe', appliedAt: s.time });
      s.locationId = 'dorm_hub';
      s.player.flags.combat_snapshot_probe = 'after';
      s.phase = 'prologue';
      s.unlockedHud.environment = !s.unlockedHud.environment;
    });
    expect(snapshots).toEqual(saved);
    seen.started[0].before.stats.hp = -1;
    seen.started[0].before.combat.log.push('只修改 START 数据');
    expect(sequence.before.stats.hp).toBe(80);
    expect(sequence.before.combat.log).toEqual(saved[1].combat.log);
    expect(engine.store.getState().stats.hp).toBe(1);
  });

  it('药物的恢复与物品消耗在 player，随后的受伤单独记录到 enemy', () => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => { s.stats.hp = 40; s.inventory.bandage = 1; });
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'item', itemId: 'bandage' })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.action).toEqual({ kind: 'item', itemId: 'bandage' });
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'enemy', 'roundEnd']);
    const [player, enemy, roundEnd] = sequence.steps;
    expect([player.before.stats.hp, player.after.stats.hp]).toEqual([40, 65]);
    expect(player.before.inventory.bandage).toBe(1);
    expect(player.after.inventory.bandage).toBeUndefined();
    expect(player.logs).toEqual([reg.t('explore.combat.log_item', { name: reg.t('explore.items.bandage.name'), heal: 25 })]);
    expect([enemy.before.stats.hp, enemy.after.stats.hp]).toEqual([65, 58]);
    expect(roundEnd.after.stats.hp).toBe(58);
    expect(player.feedback).toEqual([]);
    expect(enemy.feedback).toEqual([{ shake: 'player', float: '-7', sound: 'combat_hit' }]);
  });

  it('胜利末击保留 0 HP 敌人；READY 晚于实际 deck 奖励及全部同步 ENDED 回调，玩家数据取最新真实 state', () => {
    const { engine } = makeEngine();
    const next = startCombat(engine);
    engine.store.mutate((s) => {
      s.combat!.hp = 1;
      s.inventory.herb = 1;
      s.exploreDeckV2 = {
        ...buildDeckV2('dorm_outskirts', s, () => 0, 'normal'),
        currentCardId: 'os_bite_marks',
        queue: [],
        total: 1,
        pendingCombat: true,
        pendingCombatLoot: [{ itemId: 'herb', count: 2 }],
      };
    });
    const stoneBefore = engine.store.getState().inventory.stone_shard ?? 0;
    const seen = watchPresentation(engine);
    engine.bus.on('COMBAT_ENDED', () => {
      expect(seen.ready).toHaveLength(0);
      expect(engine.store.getState().exploreDeckV2?.pendingCombat).toBe(false);
      expect(engine.store.getState().exploreDeckV2?.done).toBe(1);
      expect(engine.store.getState().inventory.herb).toBe(3);
      // 模拟同步结算回调替换对象，终态不能再从动作开始时缓存的 s.stats / equipment 取值。
      engine.store.mutate((s) => {
        s.stats = { ...s.stats, hp: 37 };
        s.inventory = { ...s.inventory, bandage: 3 };
        s.equipment = { outerwear: { itemId: 'equip_uniform_coat', durability: 42, maxDurability: 60 } };
        s.climate = { seed: 99, bodyTemperatureC: 35.6 };
        s.time += 5;
        s.buffs = [{ id: 'terminal_probe', appliedAt: s.time }];
        s.locationId = 'dorm_hub';
        s.player = { ...s.player, flags: { ...s.player.flags, combat_snapshot_probe: 'terminal' } };
        s.unlockedHud = { ...s.unlockedHud, environment: true };
      });
    }, { priority: -100 });

    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.result).toBe('victory');
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'roundEnd']);
    expect([sequence.steps[0].before.combat.hp, sequence.steps[0].after.combat.hp]).toEqual([1, 0]);
    const final = sequence.steps[sequence.steps.length - 1].after;
    expect(engine.store.getState().combat).toBeNull();
    expect(final.combat).toMatchObject({ enemyId: 'feral_dog', hp: 0, round: 1 });
    expect(final.stats.hp).toBe(37);
    expect(final.stats).toEqual(engine.store.getState().stats);
    expect(final.equipment.outerwear?.durability).toBe(42);
    expect(final.inventory).toEqual(engine.store.getState().inventory);
    expect(final.inventory.herb).toBe(3);
    expect(final.inventory.stone_shard).toBe(stoneBefore + 1);
    expect(final.climate).toEqual({ seed: 99, bodyTemperatureC: 35.6 });
    expect(final.time).toBe(12 * 60 + 5);
    expect(final.buffs).toEqual(engine.store.getState().buffs);
    expect(final.locationId).toBe('dorm_hub');
    expect(final.player.flags.combat_snapshot_probe).toBe('terminal');
    expect(final.unlockedHud.environment).toBe(true);
    expect(seen.ended).toEqual([{ result: 'victory' }]);
    expect(seen.events.indexOf('ready')).toBeGreaterThan(seen.events.indexOf('ended'));
    expect(seen.turns).toHaveLength(1);
    expect(seen.turns[0].round).toBe(1);
    expect(next).toHaveBeenCalledTimes(1); // 不引入敌方行动或下回合意图掷骰。
  });

  it('失衡安全撤退记录 result 和终态，不增加敌方回合、不扣生存属性或掷骰', () => {
    const { engine } = makeEngine();
    const next = startCombat(engine);
    engine.store.mutate((s) => {
      s.combat!.staggered = true;
      s.combat!.intent = { kind: 'staggered', label: '固定失衡预告' };
    });
    const hunger = engine.store.getState().stats.hunger;
    const thirst = engine.store.getState().stats.thirst;
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'retreat' })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.result).toBe('retreat');
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'roundEnd']);
    expect(sequence.steps[1].after.combat.hp).toBe(100);
    expect(sequence.steps[1].after.stats).toMatchObject({ hp: 80, hunger, thirst });
    expect(engine.store.getState().combat).toBeNull();
    expect(seen.ended).toEqual([{ result: 'retreat' }]);
    expect(seen.turns).toHaveLength(1);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['attack', 'radiant_ward'] as const)('%s 失败保留敌人快照，enemy 的 0 HP 和 roundEnd 的原有保底 1 HP 分开', (action) => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.stats.hp = 2;
      s.combat!.intent = { kind: 'attack', label: '固定致命攻击', damage: 20, corruption: 0 };
      s.player.flags.spell_radiant_ward = true;
      s.archetypeSlots.actives = ['radiant_ward', ''];
    });
    const seen = watchPresentation(engine);
    const command: Command = action === 'attack'
      ? { type: 'COMBAT_ACTION', action: 'attack' }
      : { type: 'COMBAT_ACTION', action: 'spell', spellId: 'radiant_ward' };
    expect(engine.dispatch(command)).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.result).toBe('defeat');
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'enemy', 'roundEnd']);
    const [, enemy, roundEnd] = sequence.steps;
    expect(enemy.after.stats.hp).toBe(0);
    expect([roundEnd.before.stats.hp, roundEnd.after.stats.hp]).toEqual([0, 1]);
    expect(roundEnd.after.combat.hp).toBe(action === 'attack' ? 90 : 100);
    expect(roundEnd.after.combat.round).toBe(1);
    expect(engine.store.getState().combat).toBeNull();
    expect(seen.ended).toEqual([{ result: 'defeat' }]);
    expect(seen.turns).toHaveLength(1);
    expect(seen.turns[0].round).toBe(1);
  });

  it('护幕早返仍在施法、敌人受盾减伤和回合收尾的实际边界分步', () => {
    const { engine } = makeEngine();
    const next = startCombat(engine);
    engine.store.mutate((s) => {
      s.player.flags.spell_radiant_ward = true;
      s.archetypeSlots.actives = ['radiant_ward', ''];
      s.stats.corruption = 10;
      s.combat!.intent = { kind: 'attack', label: '固定攻击预告', damage: 7, corruption: 2 };
      s.equipment.outerwear = { itemId: 'equip_uniform_coat', durability: 60, maxDurability: 60 };
    });
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'radiant_ward' })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'enemy', 'roundEnd']);
    const [player, enemy, roundEnd] = sequence.steps;
    expect([player.before.stats.aether, player.after.stats.aether]).toEqual([40, 33]);
    expect([player.before.stats.corruption, player.after.stats.corruption]).toEqual([10, 8]);
    expect(player.after.stats.hp).toBe(80);
    expect(player.after.combat.wardActive).toBe(true);
    expect(enemy.after.stats.hp).toBe(77);
    expect(enemy.after.stats.corruption).toBe(8);
    expect([enemy.before.equipment.outerwear?.durability, enemy.after.equipment.outerwear?.durability]).toEqual([60, 57]);
    expect(roundEnd.after.combat).toMatchObject({ round: 2, fogCounter: 1, wardActive: false });
    expect(player.feedback).toEqual([{ sound: 'magic_cast' }]);
    expect(enemy.feedback).toEqual([{ shake: 'player', float: '-3', sound: 'combat_hit' }]);
    expect(seen.turns).toHaveLength(1);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each([80, 1])('贴身施法打断早返（初始 HP %s）只记录耗蓝和即时反击，不补发完整回合或改变原失败语义', (hp) => {
    const { engine } = makeEngine();
    const next = startCombat(engine);
    engine.store.mutate((s) => { s.stats.hp = hp; });
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'micro_bolt' })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'enemy']);
    const [player, enemy] = sequence.steps;
    expect([player.before.stats.aether, player.after.stats.aether]).toEqual([40, 32]);
    expect(player.after.stats.hp).toBe(hp);
    expect(enemy.after.stats.hp).toBe(Math.max(0, hp - 3));
    expect(enemy.after.combat).toMatchObject({ hp: 100, round: 1, fogCounter: 0, lastActionWasRiskyCast: true });
    expect(sequence.result).toBeUndefined();
    expect(engine.store.getState().combat).not.toBeNull();
    expect(seen.ended).toEqual([]);
    expect(seen.turns).toHaveLength(1);
    expect(seen.turns[0].round).toBe(1);
    expect(sequence.steps.flatMap((step) => step.feedback)).toEqual(seen.feedback);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each(['mana', 'distract'] as const)('noahSupport(%s) 只有 player 步，不触发敌方回应、回合推进或冷却递减，直写日志不因截断而丢失', (kind) => {
    const { engine, reg } = makeEngine();
    const next = startCombat(engine);
    addNoah(engine);
    engine.store.mutate((s) => {
      s.stats.aether = 20;
      s.combat!.poise = 1;
      s.combat!.log = Array.from({ length: 30 }, (_, i) => `旧战报 ${i}`);
    });
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_SUPPORT', kind })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.action).toEqual({ kind: 'support', supportKind: kind });
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player']);
    const player = sequence.steps[0];
    expect(player.after.combat).toMatchObject({ round: 1, fogCounter: 0, noahSupportCooldown: 3, noahSupported: true });
    expect(player.after.stats.hp).toBe(80);
    expect(player.after.stats.aether).toBe(kind === 'mana' ? 30 : 20);
    expect(player.logs).toEqual(kind === 'mana'
      ? [reg.t('explore.combat.log_noah_mana')]
      : [reg.t('explore.combat.log_noah_distract'), reg.t('explore.combat.log_stagger')]);
    expect(player.after.combat.log).toHaveLength(30);
    expect(sequence.steps.flatMap((step) => step.feedback)).toEqual(seen.feedback);
    expect(seen.turns).toEqual([]);
    expect(seen.ended).toEqual([]);
    expect(next).not.toHaveBeenCalled();

    // 冷却期的下一条命令仍返回 false，只产生 START / CANCEL，不产生 READY 或步骤。
    expect(engine.dispatch({ type: 'COMBAT_SUPPORT', kind })).toBe(false);
    expect(seen.ready).toHaveLength(1);
    expect(seen.cancelled).toEqual([{ id: seen.started[1].id }]);
    expect(seen.started[1].id).toBeGreaterThan(sequence.id);
  });

  it('coverNoah 记录掩护状态和日志，但不即时结算敌方攻击或消耗完整回合', () => {
    const { engine, reg } = makeEngine();
    const next = startCombat(engine);
    addNoah(engine);
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_COVER' })).toBe(true);
    const sequence = seen.ready[0];
    expect(sequence.action).toEqual({ kind: 'cover' });
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player']);
    expect(sequence.steps[0].after.combat).toMatchObject({ round: 1, fogCounter: 0, defending: true, noahCovered: true, noahSupportCooldown: 0 });
    expect(sequence.steps[0].after.stats.hp).toBe(80);
    expect(sequence.steps[0].logs).toEqual([reg.t('explore.combat.log_cover_noah')]);
    expect(sequence.steps[0].feedback).toEqual([]);
    expect(seen.turns).toEqual([]);
    expect(seen.ended).toEqual([]);
    expect(next).not.toHaveBeenCalled();
  });

  it('roundLog 与 reducePoise 直写 c.log 按真实写入顺序合流，不漏失衡消息或重复 commit 日志', () => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.player.flags.spell_dispel_pulse = true;
      s.archetypeSlots.actives = ['dispel_pulse', ''];
      s.combat!.distance = 'far';
      s.combat!.poise = 1;
      s.combat!.chargeProgress = 1;
      s.combat!.intent = { kind: 'charge', label: '固定蓄力预告', damage: 14, corruption: 0, chargeTurns: 2 };
      s.combat!.log = Array.from({ length: 30 }, (_, i) => `旧战报 ${i}`);
    });
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'dispel_pulse' })).toBe(true);
    const sequence = seen.ready[0];
    const [player, enemy, roundEnd] = sequence.steps;
    expect(player.logs).toEqual([
      reg.t('explore.combat.log_interrupt'),
      '驱雾震荡重击地面，冲击波震得对方立足不稳（破绽 -2）！',
      reg.t('explore.combat.log_stagger'),
      '驱雾震荡炸开一圈清光，造成 12 点伤害并驱散了聚拢的灰雾。',
    ]);
    expect(player.after.combat).toMatchObject({ hp: 88, staggered: true, poise: 0 });
    expect(enemy.logs).toEqual([reg.t('explore.combat.log_enemy_staggered')]);
    expect(roundEnd.logs).toEqual([]);
    expect(roundEnd.after.combat.staggerConsumed).toBe(true);
    expect(player.feedback).toEqual([
      { sound: 'magic_cast' },
      { shake: 'enemy', float: '破防失衡', sound: 'toast_unlock' },
      { shake: 'enemy', float: '破绽 -2', sound: 'combat_hit' },
    ]);
    // 原 COMBAT_TURN 的既有日志内容不扩写，新的直写消息只补入演出记录。
    expect(seen.turns[0].log).toEqual([player.logs[0], player.logs[3], ...enemy.logs]);
    expect(engine.store.getState().combat!.log).toHaveLength(30);
  });

  it.each<Command>([
    { type: 'COMBAT_ACTION', action: 'spell', spellId: 'not_equipped' },
    { type: 'COMBAT_ACTION', action: 'spell', spellId: 'micro_bolt' },
    { type: 'COMBAT_ACTION', action: 'item', itemId: 'bandage' },
    { type: 'COMBAT_ACTION', action: 'item', itemId: 'stone_shard' },
    { type: 'COMBAT_SUPPORT', kind: 'mana' },
    { type: 'COMBAT_COVER' },
  ])('invalid $type 命令保持 false 和状态/RNG 不变，START 后 CANCEL 且无步骤', (command) => {
    const { engine } = makeEngine();
    const next = startCombat(engine);
    engine.store.mutate((s) => {
      s.stats.aether = 0;
      delete s.inventory.bandage;
      s.inventory.stone_shard = 1;
    });
    const before = structuredClone(engine.store.getState());
    const seen = watchPresentation(engine);
    expect(engine.dispatch(command)).toBe(false);
    expect(seen.started).toHaveLength(1);
    expect(seen.cancelled).toEqual([{ id: seen.started[0].id }]);
    expect(seen.ready).toEqual([]);
    expect(seen.events).toEqual(['started', 'cancelled']);
    expect(engine.store.getState()).toEqual(before);
    expect(next).not.toHaveBeenCalled();
  });

  it('没有 combat 时仍保留命令 false，以 CANCEL 收束，不虚造 START 的敌人快照', () => {
    const { engine } = makeEngine();
    const seen = watchPresentation(engine);
    expect(engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(false);
    expect(engine.dispatch({ type: 'COMBAT_SUPPORT', kind: 'mana' })).toBe(false);
    expect(engine.dispatch({ type: 'COMBAT_COVER' })).toBe(false);
    expect(seen.started).toEqual([]);
    expect(seen.ready).toEqual([]);
    expect(seen.cancelled).toHaveLength(3);
    expect(new Set(seen.cancelled.map(({ id }) => id)).size).toBe(3);
  });

  it('命令抛错时 finally 发 CANCEL 并原样向外抛错，不发布不完整 READY', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    const failure = new Error('模拟原有效果异常');
    engine.effects.registerHandler('modifyStat', () => { throw failure; });
    const seen = watchPresentation(engine);
    expect(() => engine.combat.performAction('defend')).toThrow(failure);
    expect(seen.events).toEqual(['started', 'cancelled']);
    expect(seen.cancelled).toEqual([{ id: seen.started[0].id }]);
    expect(seen.ready).toEqual([]);
    expect(engine.combat.performAction('item', { itemId: 'missing_item' })).toBe(false);
    expect(seen.cancelled[1].id).toBeGreaterThan(seen.cancelled[0].id);
    expect(seen.ready).toEqual([]);
  });
});
