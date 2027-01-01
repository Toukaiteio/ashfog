// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import type { CombatPresentationSnapshot } from '../src/core/combat';
import { COMBAT_STEP_MS, CombatPlayback, combatSummaryHtml } from '../src/ui/CombatPlayback';
import { SoundManager } from '../src/core/audio/SoundManager';
import { getClimateView } from '../src/core/climate';

const cleanups: Array<() => void> = [];

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  cleanups.push(() => engine.stop());
  return { engine, reg };
}

function makePlayback(engine: GameEngine): CombatPlayback {
  const playback = new CombatPlayback(engine);
  cleanups.push(() => playback.dispose());
  return playback;
}

/** 固定正午、贴身普攻意图，留下足够血量，并避免武器击退改变测试回合。 */
function startCombat(engine: GameEngine) {
  engine.store.mutate((s) => {
    s.phase = 'world'; s.player.flags.prologue_completed = true;
    s.locationId = 'dorm_outskirts';
    s.time = 12 * 60;
    s.learnedSpells = ['glimmer_bolt'];
    s.stats.hp = 90;
    s.stats.aether = 80;
    s.stats.corruption = 0;
    delete s.equipment.hand;
  });
  engine.effects.dispatch([{ type: 'startCombat', enemyId: 'feral_dog' }]);
  engine.store.mutate((s) => {
    const c = s.combat!;
    c.hp = 100;
    c.maxHp = 100;
    c.distance = 'close';
    c.intent = { kind: 'attack', label: '本回合扑咬', damage: 7, corruption: 0 };
    c.fogCounter = 0;
  });
  return engine.store.getState().combat!;
}

function expectSnapshot(playback: CombatPlayback, snapshot: CombatPresentationSnapshot): void {
  const { combat, stats, equipment, inventory, climate, time, buffs, dormLampFuelHours, locationId, player, phase, unlockedHud, spellMastery } = playback.getState();
  expect({ combat, stats, equipment, inventory, climate, time, buffs, dormLampFuelHours, locationId, player: { flags: player.flags }, phase, unlockedHud, spellMastery }).toEqual(snapshot);
}

type Interruption = 'cancel' | 'LOAD_SLOT' | 'NEW_GAME' | 'dispose';
const interruptions: Interruption[] = ['cancel', 'LOAD_SLOT', 'NEW_GAME', 'dispose'];
const saveSlot = 'combat-playback';

function interrupt(kind: Interruption, engine: GameEngine, playback: CombatPlayback): void {
  switch (kind) {
    case 'cancel':
      playback.cancel();
      break;
    case 'LOAD_SLOT':
      engine.dispatch({ type: 'LOAD_SLOT', slotId: saveSlot });
      break;
    case 'NEW_GAME':
      engine.dispatch({ type: 'NEW_GAME', seed: 34 });
      break;
    case 'dispose':
      playback.dispose();
      break;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('CombatPlayback 纯计时器播放', () => {
  it('结算期间的原始音效被抑制，阶段音效去重，取消时丢弃尚未播放的奖励音', () => {
    const { engine } = makeEngine();
    const sound = new SoundManager();
    sound.bindBus(engine.bus);
    const play = vi.spyOn(sound, 'play').mockImplementation(() => {});
    engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: true });
    engine.bus.emit('COMBAT_TURN', { round: 2, log: ['造成伤害'] });
    engine.bus.emit('COMBAT_FEEDBACK', { sound: 'combat_hit' });
    engine.bus.emit('MAGIC_CAST', {});
    engine.bus.emit('ITEM_ADDED', { itemId: 'bandage', count: 1 });
    expect(play).not.toHaveBeenCalled();
    engine.bus.emit('COMBAT_PLAYBACK_CUE', { sounds: ['combat_hit', 'combat_hit', 'magic_cast'] });
    expect(play.mock.calls).toEqual([['combat_hit'], ['magic_cast']]);
    engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: false, cancelled: true });
    engine.bus.emit('COMBAT_PLAYBACK_CUE', { sounds: ['combat_hit'] });
    expect(play).toHaveBeenCalledTimes(2);
    engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: true });
    engine.bus.emit('ITEM_ADDED', { itemId: 'bandage', count: 1 });
    engine.bus.emit('ITEM_ADDED', { itemId: 'bandage', count: 1 });
    engine.bus.emit('COMBAT_PLAYBACK_CHANGED', { active: false });
    expect(play.mock.calls.at(-1)).toEqual(['item_pickup']);
    expect(play).toHaveBeenCalledTimes(3);
  });

  it('订阅回调中取消播放不会在返回后重新挂 timer 或发出 CUE', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    const playback = makePlayback(engine);
    const cues = vi.fn();
    engine.bus.on('COMBAT_PLAYBACK_CUE', cues);
    playback.subscribe((step) => { if (step) playback.cancel(); });
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'defend' })).toBe(true);
    expect(playback.busy).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(cues).not.toHaveBeenCalled();
  });

  it('核心同步结果与直接 dispatch 相同，getState 仅按 player / enemy / roundEnd 推进', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    const before = structuredClone(engine.store.getState());
    const { engine: control } = makeEngine();
    control.store.replace(structuredClone(before));
    control.rng.setState(engine.rng.getState());
    const playback = makePlayback(engine);
    const cues = vi.fn();
    const changed = vi.fn();
    engine.bus.on('COMBAT_PLAYBACK_CUE', cues);
    engine.bus.on('COMBAT_PLAYBACK_CHANGED', changed);
    const command = { type: 'COMBAT_ACTION', action: 'defend' } as const;

    expect(control.dispatch(command)).toBe(true);
    const committed = structuredClone(control.store.getState());
    expect(playback.submit(command)).toBe(true);
    expect(engine.store.getState()).toEqual(committed);

    const sequence = playback.sequence!;
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'enemy', 'roundEnd']);
    const player = sequence.steps[0]!;
    const enemy = sequence.steps[1]!;
    const roundEnd = sequence.steps[2]!;
    expect(sequence.before.combat).toEqual(before.combat);
    expect(sequence.before.stats).toEqual(before.stats);
    expect(playback.busy).toBe(true);
    expect(playback.phase).toBe('player');
    expect(playback.steps).toEqual([player]);
    expectSnapshot(playback, player.after);
    expect(playback.getState().stats.hp).toBe(90);
    expect(playback.getState().stats.aether).toBe(86);
    expect(playback.getState().combat!.round).toBe(before.combat!.round);
    expect(committed.stats.hp).toBe(87);
    expect(committed.combat!.round).toBe(before.combat!.round + 1);
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(COMBAT_STEP_MS.player - 1);
    expect(playback.phase).toBe('player');
    expect(cues).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(playback.phase).toBe('enemy');
    expect(playback.steps).toEqual([player, enemy]);
    expectSnapshot(playback, enemy.after);
    expect(playback.getState().stats.hp).toBe(87);
    expect(playback.getState().combat!.round).toBe(before.combat!.round);
    expect(engine.store.getState()).toEqual(committed);

    vi.advanceTimersByTime(COMBAT_STEP_MS.enemy);
    expect(playback.phase).toBe('roundEnd');
    expect(playback.steps).toEqual(sequence.steps);
    expectSnapshot(playback, {
      ...roundEnd.after,
      combat: { ...roundEnd.after.combat, intent: roundEnd.before.combat.intent },
    });
    expect(playback.getState().combat!.round).toBe(before.combat!.round + 1);
    expect(playback.getState().combat!.fogCounter).toBe(1);
    // 下一轮意图已在核心生成，但不能冒充本轮正在播放的意图。
    expect(playback.getState().combat!.intent).toEqual(before.combat!.intent);
    expect(engine.store.getState()).toEqual(committed);

    vi.advanceTimersByTime(COMBAT_STEP_MS.roundEnd - 1);
    expect(playback.busy).toBe(true);
    vi.advanceTimersByTime(1);
    expect(playback.busy).toBe(false);
    expect(playback.phase).toBeNull();
    expect(playback.getState()).toBe(engine.store.getState());
    expect(engine.store.getState()).toEqual(committed);
    expect(cues).toHaveBeenCalledTimes(3);
    expect(changed.mock.calls).toEqual([[{ active: true }], [{ active: false }]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('预留按下锁可提交本次动作，播放 busy 时拒绝所有追加 submit，且不排队', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    const playback = makePlayback(engine);
    const cues = vi.fn();
    engine.bus.on('COMBAT_PLAYBACK_CUE', cues);

    expect(playback.reserve()).toBe(true);
    expect(playback.busy).toBe(true);
    expect(playback.reserve()).toBe(false);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'defend' })).toBe(true);
    const sequence = playback.sequence;
    const committed = structuredClone(engine.store.getState());
    const dispatch = vi.spyOn(engine, 'dispatch');

    expect(playback.reserve()).toBe(false);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(false);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' })).toBe(false);
    expect(playback.submit({ type: 'COMBAT_SUPPORT', kind: 'mana' })).toBe(false);
    expect(playback.submit({ type: 'COMBAT_COVER' })).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
    expect(playback.sequence).toBe(sequence);
    expect(vi.getTimerCount()).toBe(1);
    expect(engine.store.getState()).toEqual(committed);

    vi.runAllTimers();
    expect(playback.busy).toBe(false);
    expect(playback.sequence).toBe(sequence);
    expect(cues).toHaveBeenCalledTimes(3);
    expect(dispatch).not.toHaveBeenCalled();
    expect(engine.store.getState()).toEqual(committed);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('胜利末击的 0 HP 敌人保留到播放结束，战利品和首胜奖励同步且仅生效一次', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.combat!.hp = 1;
      s.combat!.lootItemId = 'bandage';
      s.combat!.lootCount = 2;
    });
    const before = structuredClone(engine.store.getState());
    const lootBefore = before.inventory.bandage ?? 0;
    const defeatsBefore = before.enemyAnalysis.feral_dog?.defeats ?? 0;
    const playback = makePlayback(engine);
    const ended = vi.fn();
    engine.bus.on('COMBAT_ENDED', ended);
    expect(before.player.flags.first_combat_won).not.toBe(true);

    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    const sequence = playback.sequence!;
    const committed = structuredClone(engine.store.getState());
    expect(sequence.result).toBe('victory');
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player', 'roundEnd']);
    expect(committed.combat).toBeNull();
    expect(committed.inventory.bandage).toBe(lootBefore + 2);
    expect(committed.enemyAnalysis.feral_dog!.defeats).toBe(defeatsBefore + 1);
    expect(committed.player.flags.first_combat_won).toBe(true);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledWith({ result: 'victory' });
    expect(playback.phase).toBe('player');
    expect(playback.getState().combat).toMatchObject({ enemyId: 'feral_dog', hp: 0 });
    expect(playback.getState().inventory.bandage ?? 0).toBe(lootBefore);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(false);

    vi.advanceTimersByTime(COMBAT_STEP_MS.player);
    expect(playback.phase).toBe('roundEnd');
    expect(playback.busy).toBe(true);
    expect(playback.getState().combat).toMatchObject({ enemyId: 'feral_dog', hp: 0 });
    expect(playback.getState().inventory.bandage).toBe(lootBefore + 2);
    expect(engine.store.getState()).toEqual(committed);
    vi.advanceTimersByTime(COMBAT_STEP_MS.roundEnd - 1);
    expect(playback.getState().combat!.hp).toBe(0);
    vi.advanceTimersByTime(1);
    expect(playback.busy).toBe(false);
    expect(playback.getState().combat).toBeNull();

    vi.runAllTimers();
    expect(playback.sequence).toBe(sequence);
    expect(playback.steps).toEqual(sequence.steps);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(engine.store.getState()).toEqual(committed);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('终结回调的未来体温、时间、Buff 与环境门槛按步骤覆盖，未快照的玩家名字仍取实时值', () => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.combat!.hp = 1;
      s.phase = 'world';
      s.locationId = 'region_rooftop';
      s.player.flags.prologue_completed = true;
      s.unlockedHud.environment = true;
      s.climate = { seed: 33, bodyTemperatureC: 35.9 };
      s.buffs = [{ id: 'before_climate_probe', appliedAt: s.time, expiresAt: s.time + 60 }];
    });
    const before = structuredClone(engine.store.getState());
    const playback = makePlayback(engine);
    engine.bus.on('COMBAT_ENDED', () => {
      engine.store.mutate((s) => {
        s.climate = { seed: 99, bodyTemperatureC: 36.6 };
        s.time += 30;
        s.buffs = [{ id: 'after_climate_probe', appliedAt: s.time }];
        s.dormLampFuelHours = 9;
        s.locationId = 'dorm_hub';
        s.player = { ...s.player, name: '实时名字', flags: { ...s.player.flags, prologue_completed: false } };
        s.phase = 'prologue';
        s.unlockedHud = { ...s.unlockedHud, environment: false };
      });
    }, { priority: -100 });

    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    const committed = structuredClone(engine.store.getState());
    const sequence = playback.sequence!;
    expect(playback.phase).toBe('player');
    expectSnapshot(playback, sequence.steps[0].after);
    const shown = playback.getState();
    expect(shown.climate).toEqual(before.climate);
    expect(shown.time).toBe(before.time);
    expect(shown.buffs).toEqual(before.buffs);
    expect(shown.dormLampFuelHours).toBe(before.dormLampFuelHours);
    expect(shown.locationId).toBe(before.locationId);
    expect(shown.player.flags.prologue_completed).toBe(true);
    expect(shown.phase).toBe('world');
    expect(shown.unlockedHud.environment).toBe(true);
    expect(shown.player.name).toBe('实时名字');
    expect(getClimateView(engine.reg, shown)).toEqual(getClimateView(engine.reg, before));
    expect(getClimateView(engine.reg, shown)).toMatchObject({ active: true, exposure: 'outdoor', stage: 'cold' });
    expect(committed.climate).toEqual({ seed: 99, bodyTemperatureC: 36.6 });
    expect(committed.locationId).toBe('dorm_hub');

    vi.advanceTimersByTime(COMBAT_STEP_MS.player);
    expect(playback.phase).toBe('roundEnd');
    const terminal = sequence.steps[1];
    expectSnapshot(playback, {
      ...terminal.after,
      combat: { ...terminal.after.combat, intent: terminal.before.combat.intent },
    });
    const final = playback.getState();
    expect(final.climate).toEqual(committed.climate);
    expect(final.time).toBe(committed.time);
    expect(final.buffs).toEqual(committed.buffs);
    expect(final.dormLampFuelHours).toBe(9);
    expect(final.locationId).toBe('dorm_hub');
    expect(final.player.flags.prologue_completed).toBe(false);
    expect(final.phase).toBe('prologue');
    expect(final.unlockedHud.environment).toBe(false);
    expect(getClimateView(engine.reg, final)).toEqual(getClimateView(engine.reg, committed));
    expect(getClimateView(engine.reg, final)).toMatchObject({ active: false, exposure: 'indoor', stage: 'normal' });
    vi.advanceTimersByTime(COMBAT_STEP_MS.roundEnd);
    expect(playback.getState()).toBe(engine.store.getState());
    expect(engine.store.getState()).toEqual(committed);
  });

  it.each([
    { itemId: 'bandage', stat: 'hp', gainKey: 'hp_gain', nominal: 25 },
    { itemId: 'mana_potion', stat: 'aether', gainKey: 'aether_gain', nominal: 30 },
  ] as const)('$itemId 满值截断后摘要只报实际恢复，并将随后受伤单列', ({ itemId, stat, gainKey, nominal }) => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.stats.hp = 98;
      s.stats.aether = 98;
      s.inventory[itemId] = 1;
    });
    const playback = makePlayback(engine);
    const gain = reg.t(`explore.combat.playback.${gainKey}`, { value: 2 });
    const loss = reg.t('explore.combat.playback.hp_loss', { value: 7 });

    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'item', itemId })).toBe(true);
    const committed = structuredClone(engine.store.getState());
    const player = playback.sequence!.steps[0]!;
    expect(player.after.stats[stat] - player.before.stats[stat]).toBe(2);
    expect(playback.getState().stats[stat]).toBe(100);
    expect(playback.getState().inventory[itemId] ?? 0).toBe(0);
    const playerSummary = combatSummaryHtml(engine, playback);
    expect(playerSummary).toContain(gain);
    expect(playerSummary).not.toContain(reg.t(`explore.combat.playback.${gainKey}`, { value: nominal }));
    expect(playerSummary).not.toContain(loss);

    vi.advanceTimersByTime(COMBAT_STEP_MS.player);
    expect(playback.phase).toBe('enemy');
    const enemySummary = combatSummaryHtml(engine, playback);
    expect(enemySummary).toContain(gain);
    expect(enemySummary).toContain(loss);
    if (stat === 'hp') {
      expect(enemySummary).not.toContain(reg.t('explore.combat.playback.hp_loss', { value: 5 }));
    }
    expect(engine.store.getState()).toEqual(committed);

    vi.runAllTimers();
    expect(combatSummaryHtml(engine, playback)).toContain(gain);
    expect(combatSummaryHtml(engine, playback)).toContain(loss);
    expect(engine.store.getState()).toEqual(committed);
  });

  it('受伤摘要使用生命下限和污染上限截断后的实际变化，而非标称伤害', () => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.stats.hp = 3;
      s.stats.corruption = 99.8;
      s.combat!.intent = { kind: 'attack', label: '本回合扑咬', damage: 7, corruption: 4 };
    });
    const playback = makePlayback(engine);

    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    const committed = structuredClone(engine.store.getState());
    expect(playback.sequence!.result).toBe('defeat');
    expect(committed.stats.hp).toBe(1); // 核心已执行脱战保底，敌方步骤仍应显示受击到 0。
    vi.advanceTimersByTime(COMBAT_STEP_MS.player);
    expect(playback.phase).toBe('enemy');
    expect(playback.getState().stats.hp).toBe(0);
    expect(playback.getState().stats.corruption).toBe(100);
    const summary = combatSummaryHtml(engine, playback);
    expect(summary).toContain(reg.t('explore.combat.playback.hp_loss', { value: 3 }));
    expect(summary).not.toContain(reg.t('explore.combat.playback.hp_loss', { value: 7 }));
    expect(summary).toContain(reg.t('explore.combat.playback.corruption_gain', { value: 0.2 }));
    expect(summary).not.toContain(reg.t('explore.combat.playback.corruption_gain', { value: 4 }));

    vi.runAllTimers();
    expect(engine.store.getState()).toEqual(committed);
    expect(playback.getState()).toBe(engine.store.getState());
  });

  it.each([
    { analysisLv: 0, encounters: 1 },
    { analysisLv: 1, encounters: 2 },
  ])('analysisLv $analysisLv 的摘要遵守破绽可见性，完成后保留摘要也不越权', ({ analysisLv, encounters }) => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    engine.store.mutate((s) => {
      s.enemyAnalysis.feral_dog = { enemyId: 'feral_dog', encounters, defeats: 0, clueCount: 0 };
    });
    const playback = makePlayback(engine);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'defend' })).toBe(true);
    expect(playback.sequence!.steps[0]!.before.combat.poise).toBe(2);
    expect(playback.sequence!.steps[0]!.after.combat.poise).toBe(1);
    const poise = reg.t('explore.combat.playback.poise', { before: 2, after: 1 });
    const checkSummary = () => {
      const summary = combatSummaryHtml(engine, playback);
      expect(summary).not.toBe('');
      if (analysisLv === 0) expect(summary).not.toContain('破绽');
      else expect(summary).toContain(poise);
    };

    checkSummary();
    vi.runAllTimers();
    checkSummary();
  });

  it.each(['mana', 'distract'] as const)('诺亚 %s 援护只播放玩家步骤，不额外产生敌方回合', (kind) => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
    ]);
    engine.store.mutate((s) => {
      s.combat!.noahSupportCooldown = 0;
      s.stats.aether = 98;
    });
    const before = structuredClone(engine.store.getState());
    const playback = makePlayback(engine);
    const cues = vi.fn();
    engine.bus.on('COMBAT_PLAYBACK_CUE', cues);

    expect(playback.submit({ type: 'COMBAT_SUPPORT', kind })).toBe(true);
    const sequence = playback.sequence!;
    const committed = structuredClone(engine.store.getState());
    expect(sequence.action).toEqual({ kind: 'support', supportKind: kind });
    expect(sequence.steps.map((step) => step.phase)).toEqual(['player']);
    expect(committed.stats.hp).toBe(before.stats.hp);
    expect(committed.stats.aether).toBe(kind === 'mana' ? 100 : before.stats.aether);
    expect(committed.combat).toMatchObject({
      round: before.combat!.round,
      intent: before.combat!.intent,
      distance: before.combat!.distance,
      fogCounter: before.combat!.fogCounter,
      noahSupportCooldown: 3,
      noahSupported: true,
      poise: before.combat!.poise - (kind === 'distract' ? 1 : 0),
    });
    expect(playback.phase).toBe('player');
    expect(cues).toHaveBeenCalledTimes(1);
    expect(cues).toHaveBeenCalledWith({ sounds: ['toast_unlock'] });
    vi.advanceTimersByTime(COMBAT_STEP_MS.player - 1);
    expect(playback.busy).toBe(true);
    vi.advanceTimersByTime(1);
    expect(playback.busy).toBe(false);
    expect(playback.phase).toBeNull();
    vi.runAllTimers();
    expect(playback.steps).toEqual(sequence.steps);
    expect(cues).toHaveBeenCalledTimes(1);
    expect(engine.store.getState()).toEqual(committed);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(interruptions)('%s 清除播放 timer 和按下锁，不发送过期 CUE', (kind) => {
    const { engine } = makeEngine();
    startCombat(engine);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: saveSlot });
    const playback = makePlayback(engine);
    const cues = vi.fn();
    const changed = vi.fn();
    const notified = vi.fn();
    engine.bus.on('COMBAT_PLAYBACK_CUE', cues);
    engine.bus.on('COMBAT_PLAYBACK_CHANGED', changed);
    playback.subscribe(notified);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'defend' })).toBe(true);
    const sequence = playback.sequence!;
    expect(playback.busy).toBe(true);
    expect(cues).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(COMBAT_STEP_MS.player - 1);

    interrupt(kind, engine, playback);
    expect(playback.busy).toBe(false);
    expect(playback.phase).toBeNull();
    expect(playback.sequence).toBeNull();
    expect(playback.steps).toEqual([]);
    expect(playback.getState()).toBe(engine.store.getState());
    expect(vi.getTimerCount()).toBe(0);
    expect(changed.mock.calls).toEqual([[{ active: true }], [{ active: false, cancelled: true }]]);

    // 同一个生命周期入口也必须释放尚未提交、还没有 timer 的按下锁。
    expect(playback.reserve()).toBe(true);
    expect(playback.busy).toBe(true);
    interrupt(kind, engine, playback);
    expect(playback.busy).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const committed = structuredClone(engine.store.getState());
    const notificationCount = notified.mock.calls.length;
    const changeCount = changed.mock.calls.length;

    if (kind === 'dispose') {
      // 已退订的实例不应被后来到达的 START / READY 重新唤醒。
      const id = sequence.id + 1;
      engine.bus.emit('COMBAT_PRESENTATION_STARTED', { id, action: sequence.action, before: sequence.before });
      engine.bus.emit('COMBAT_PRESENTATION_READY', { ...sequence, id });
    }
    vi.advanceTimersByTime(COMBAT_STEP_MS.player + COMBAT_STEP_MS.enemy + COMBAT_STEP_MS.roundEnd);
    expect(cues).toHaveBeenCalledTimes(1);
    expect(notified).toHaveBeenCalledTimes(notificationCount);
    expect(changed).toHaveBeenCalledTimes(changeCount);
    expect(playback.busy).toBe(false);
    expect(playback.sequence).toBeNull();
    expect(playback.getState()).toBe(engine.store.getState());
    expect(engine.store.getState()).toEqual(committed);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('完成后保留 sequence 和 steps，空闲与 reserve 不清历史，下一次动作才替换', () => {
    const { engine, reg } = makeEngine();
    startCombat(engine);
    const playback = makePlayback(engine);
    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'defend' })).toBe(true);
    const sequence = playback.sequence!;
    vi.runAllTimers();
    const steps = playback.steps;
    const completedSequence = structuredClone(sequence);
    const summary = combatSummaryHtml(engine, playback);
    expect(playback.busy).toBe(false);
    expect(playback.sequence).toBe(sequence);
    expect(steps).toEqual(sequence.steps);
    expect(summary).toContain(reg.t('explore.combat.playback.summary'));

    vi.advanceTimersByTime(10_000);
    expect(playback.sequence).toBe(sequence);
    expect(playback.steps).toBe(steps);
    expect(combatSummaryHtml(engine, playback)).toBe(summary);
    expect(playback.reserve()).toBe(true);
    expect(playback.sequence).toBe(sequence);
    expect(playback.steps).toBe(steps);
    playback.release();
    expect(playback.busy).toBe(false);

    expect(playback.submit({ type: 'COMBAT_ACTION', action: 'attack' })).toBe(true);
    expect(playback.sequence).not.toBe(sequence);
    expect(playback.sequence!.id).not.toBe(sequence.id);
    expect(playback.phase).toBe('player');
    expect(playback.steps).toEqual([playback.sequence!.steps[0]]);
    expect(playback.steps).not.toBe(steps);
    expect(sequence).toEqual(completedSequence);
  });
});
