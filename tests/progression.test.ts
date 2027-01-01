import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { combatAttack, combatSpells } from '../src/core/combat';
import { ARCHETYPE_SPELLS, canonicalSpellId, isSpellUnlocked, knowsSpell } from '../src/core/systems/config';
import { practiceSpell, spellMastery, spellMasteryDiscount } from '../src/core/systems/spellMastery';
import {
  ATTRIBUTE_MAX, attribute, awardExperience, dexterityMinutes, manaRegenBonus,
  payableSpellMp, readProgression, spellMpCost, spendPoint,
} from '../src/core/systems/progression';

const reg = createContentRegistry('zh-CN');
let engine: GameEngine;

beforeEach(() => {
  engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.player.flags.prologue_completed = true;
    s.locationId = 'dorm_outskirts';
    s.time = 720;
    s.equipment = {};
    s.partyMembers = [];
    s.stats.hp = s.stats.aether = 80;
    s.climate = { seed: 33, bodyTemperatureC: 36.6 };
  });
});
afterEach(() => engine.stop());

describe('成长与战斗结算', () => {
  it('缺省旧档只读，跨级保留余量；拒绝无效经验、非法属性及超支', () => {
    const state = structuredClone(engine.store.getState());
    const flags = { ...state.player.flags };
    expect(readProgression(state)).toEqual({ level: 1, experience: 0, required: 20, points: 0 });
    for (const n of [0, -5, NaN, Infinity]) awardExperience(state, n);
    expect(spendPoint(state, 'body')).toBe(false);
    expect(state.player.flags).toEqual(flags);
    awardExperience(state, 53);
    expect(readProgression(state)).toEqual({ level: 3, experience: 3, required: 40, points: 2 });
    expect(spendPoint(state, '__proto__')).toBe(false);
    expect(spendPoint(state, 'magic')).toBe(true);
    expect(spendPoint(state, 'dexterity')).toBe(true);
    expect(spendPoint(state, 'focus')).toBe(false);
    expect(manaRegenBonus(state)).toBe(0.1);
    expect(dexterityMinutes(state, 20)).toBe(19);
    expect(dexterityMinutes(state, 0)).toBe(0);
    awardExperience(state, 1e9);
    for (let i = 0; i < ATTRIBUTE_MAX; i++) expect(spendPoint(state, 'body')).toBe(true);
    const points = readProgression(state).points;
    expect(spendPoint(state, 'body')).toBe(false);
    expect(readProgression(state).points).toBe(points);
  });

  it('胜利只发一次经验，撤退和重复命令不发；加点命令消耗一点', () => {
    engine.combat.start('feral_dog');
    engine.store.mutate((s) => { s.combat!.staggered = true; });
    expect(engine.combat.performAction('retreat')).toBe(true);
    expect(readProgression(engine.store.getState()).experience).toBe(0);
    engine.combat.start('feral_dog', 100);
    expect(engine.combat.performAction('attack')).toBe(true);
    expect(engine.combat.performAction('attack')).toBe(false);
    expect(readProgression(engine.store.getState())).toMatchObject({ level: 2, experience: 0, points: 1 });
    expect(engine.dispatch({ type: 'ALLOCATE_POINT', attribute: 'body' })).toBe(true);
    expect(engine.dispatch({ type: 'ALLOCATE_POINT', attribute: 'body' })).toBe(false);
    expect(attribute(engine.store.getState(), 'body')).toBe(1);
  });

  it('体魄、魔力的伤害预览与结算相符；专注只在首次见敌和实际加点时增加线索', () => {
    engine.store.mutate((s) => {
      awardExperience(s, 140);
      for (const id of ['body', 'magic', 'focus']) spendPoint(s, id);
    });
    engine.rng.next = () => 0;
    engine.combat.start('feral_dog', 0, { distance: 'close' });
    const s = engine.store.getState();
    const c = s.combat!;
    expect(s.enemyAnalysis.feral_dog.clueCount).toBe(1);
    expect(combatAttack(s, c, reg).damage.min).toBe(9);
    const before = c.hp;
    const hit = c.intent!.damage!;
    expect(engine.combat.performAction('attack')).toBe(true);
    expect(engine.store.getState().stats.hp).toBe(80 - hit + 1);
    expect(engine.store.getState().combat!.hp).toBe(before - 9);
    engine.store.mutate((st) => { st.combat!.distance = 'far'; });
    const next = engine.store.getState();
    expect(combatSpells(next, next.combat!)[0].damage?.min).toBe(22);
    expect(engine.combat.performAction('spell')).toBe(true);
    expect(engine.store.getState().combat!.hp).toBe(before - 9 - 22);
    engine.store.mutate((st) => { st.combat!.staggered = true; });
    engine.combat.performAction('retreat');
    engine.store.mutate((st) => { spendPoint(st, 'focus'); });
    engine.combat.start('feral_dog');
    expect(engine.store.getState().enemyAnalysis.feral_dog.clueCount).toBe(2);
  });
});

describe('学会即可使用的法术', () => {
  it('新学从零开始，重复学习保留熟练度；别名共用记录，旧档缺省只读并能存取', () => {
    const old = { ...structuredClone(engine.store.getState()), spellMastery: undefined };
    expect(spellMastery(old, 'glimmer_bolt')).toBe(60);
    expect(old.spellMastery).toBeUndefined();
    engine.effects.dispatch([{ type: 'learnSpell', spellId: 'glimmer_scout' }]);
    expect(spellMastery(engine.store.getState(), 'glimmer_scout')).toBe(0);
    engine.effects.dispatch([
      { type: 'practiceSpell', spellId: 'glimmer_scout' },
      { type: 'practiceSpell', spellId: 'glimmer_bolt' },
      { type: 'practiceSpell', spellId: 'unknown' },
      { type: 'learnSpell', spellId: 'glimmer_scout' },
    ]);
    expect(engine.store.getState().spellMastery).toEqual({ micro_bolt: 60.5, glimmer_scout: 0.5 });
    engine.saves.save('manual_1', engine.store.getState());
    engine.store.mutate(s => { s.spellMastery = {}; });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(engine.store.getState().spellMastery).toEqual({ micro_bolt: 60.5, glimmer_scout: 0.5 });
  });

  it('40 次有效使用提升一档，满熟练度封顶；零熟练度能立即施法', () => {
    engine.effects.dispatch([{ type: 'learnSpell', spellId: 'radiant_ward' }]);
    const s = engine.store.getState();
    expect(spellMasteryDiscount(s, 'radiant_ward')).toBe(0);
    for (let i = 0; i < 39; i++) practiceSpell(s, 'radiant_ward');
    expect(spellMastery(s, 'radiant_ward')).toBe(19.5);
    expect(payableSpellMp(s, 7, 'radiant_ward')).toBe(7);
    practiceSpell(s, 'radiant_ward');
    expect(payableSpellMp(s, 7, 'radiant_ward')).toBe(6.86);
    for (let i = 0; i < 200; i++) practiceSpell(s, 'radiant_ward');
    expect(spellMastery(s, 'radiant_ward')).toBe(100);
    expect(spellMasteryDiscount(s, 'radiant_ward')).toBe(0.1);
    engine.store.mutate(st => { st.spellMastery!.radiant_ward = 0; });
    engine.combat.start('feral_dog');
    expect(engine.combat.performAction('spell', { spellId: 'radiant_ward' })).toBe(true);
    expect(spellMastery(engine.store.getState(), 'radiant_ward')).toBe(0.5);
    expect(engine.combat.performAction('spell', { spellId: 'not_learned' })).toBe(false);
    expect(spellMastery(engine.store.getState(), 'radiant_ward')).toBe(0.5);
  });



  it('初始微光熟练度 60，学习表和旧标记共同生效，旧槽位不再限制可用法术', () => {
    const known = () => ARCHETYPE_SPELLS.filter((def) => isSpellUnlocked(engine.store.getState(), def)).map((def) => def.id);
    expect(known()).toEqual(['micro_bolt']);
    expect(spellMastery(engine.store.getState(), 'glimmer_bolt')).toBe(60);
    engine.store.mutate((s) => {
      s.player.flags.spell_dispels_pulse = true;
      s.player.flags.passive_silent_step = true;
      s.learnedSpells.push('radiant_ward');
    });
    expect(known()).toEqual(['micro_bolt', 'radiant_ward', 'dispel_pulse', 'silent_step']);
    engine.combat.start('feral_dog');
    expect(combatSpells(engine.store.getState(), engine.store.getState().combat!).map(spell => spell.id)).toEqual(['micro_bolt', 'radiant_ward', 'dispel_pulse']);
    expect(engine.combat.performAction('spell', { spellId: 'silent_step' })).toBe(false);
    expect(engine.store.getState().stats.aether).toBe(80);
    expect(knowsSpell(engine.store.getState(), 'silent_step')).toBe(true);
  });

  it('无效、未学与被动术式不能通过写旧槽位施放；已学法术不需要槽位', () => {
    engine.store.mutate((s) => { s.archetypeSlots = { actives: ['glimmer_bolt', 'radiant_ward'], passive: 'silent_step' }; });
    engine.combat.start('feral_dog');
    expect(engine.combat.performAction('spell', { spellId: 'radiant_ward' })).toBe(false);
    expect(engine.combat.performAction('spell', { spellId: 'invalid' })).toBe(false);
    expect(engine.combat.performAction('spell', { spellId: 'micro_bolt' })).toBe(true);
  });

  it.each([
    { id: 'glimmer_bolt', base: 8, maid: false, cost: 3.525 },
    { id: 'radiant_ward', base: 7, maid: true, cost: 2.4 },
    { id: 'dispel_pulse', base: 12, maid: true, cost: 5.4 },
  ])('$id：专注、特质与队伍减耗叠加，预览、临界可用值与实扣一致', ({ id, base, maid, cost }) => {
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
    ]);
    engine.store.mutate((s) => {
      awardExperience(s, 20);
      spendPoint(s, 'focus');
      s.playerTraits = ['mana_focus'];
      s.player.flags.spell_radiant_ward = s.player.flags.spell_dispel_pulse = true;
      s.player.flags.noah_dress_morning_done = s.player.flags.noah_maid_outfit_today = maid;
      s.stats.aether = cost - 0.01;
    });
    engine.combat.start('feral_dog');
    const s = engine.store.getState();
    expect(spellMpCost(s, base)).toBe(base - 3);
    expect(payableSpellMp(s, base, id)).toBe(cost);
    expect(combatSpells(s, s.combat!).find(spell => spell.id === canonicalSpellId(id))).toMatchObject({ cost, disabled: true });
    expect(engine.combat.performAction('spell', { spellId: id })).toBe(false);
    engine.store.mutate((st) => { st.stats.aether = cost; });
    expect(engine.combat.performAction('spell', { spellId: id })).toBe(true);
    expect(engine.store.getState().stats.aether).toBe(0);
  });
});
