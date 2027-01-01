import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { canBeginPartnership, SCANDAL_COOLDOWN_MINUTES } from '../src/core/relationship/PartnershipSystem';
import { academicSessionReason, courseProgress } from '../src/core/systems/academics';
import { getAccessibleItemCount } from '../src/core/itemRouting';
import { renderNpcRowsHtml } from '../src/ui/npcView';
import { renderAcademicProgress } from '../src/ui/ProgressionView';

const reg = createContentRegistry('zh-CN');
let engine: GameEngine;
let saves: SaveManager;
const state = () => engine.store.getState();
const choose = (choiceId: string, waitForText = false) => engine.dispatch({ type: 'CHOOSE', choiceId, waitForText });
const finish = () => engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
const reload = () => {
  saves.save('manual_1', state());
  engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
};

beforeEach(() => {
  saves = new SaveManager(new MemoryStorageAdapter(), reg);
  engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 71 });
  engine.store.mutate(s => {
    s.phase = 'world';
    s.player.flags.prologue_completed = s.player.flags.campus_restored = true;
    s.player.flags.noah_awake = true;
    s.time = 4 * 1440 + 13 * 60;
    s.locationId = 'campus_lecture_hall';
    for (const id of ['noah', 'lina']) {
      s.npcs[id].met = true;
      s.npcs[id].status = 'normal';
      s.npcs[id].isCompanion = false;
    }
    s.stats.hp = s.stats.aether = 80;
    s.climate.bodyTemperatureC = 36.6;
  });
});
afterEach(() => engine.stop());

function crossroads(attitude = 60) {
  engine.store.mutate(s => {
    s.locationId = 'homeward_crossroads';
    s.player.flags.homecoming_noah_travelling = true;
    s.npcs.noah.isCompanion = true;
  });
  engine.effects.dispatchOne({ type: 'modifyNpcAttitude', npcId: 'noah', set: attitude });
}

describe('返乡分别与支线关系入口', () => {
  it('60 是亲吻分支的精确门槛，低于门槛仍可正常返乡', () => {
    crossroads(59.99);
    expect(choose('hc_part_noah_close')).toBe(false);
    expect(choose('hc_part_noah')).toBe(true);
    expect(state().locationId).toBe('poplar_station');
    expect(state().partnerships).toBeUndefined();
    expect(state().log.some(l => l.key === 'romance.noah.kiss_1')).toBe(false);
  });

  it('亲吻前、回应时和回应正文中均可存档，抱住后只建立一次关系', () => {
    crossroads();
    expect(choose('hc_part_noah_close', true)).toBe(true);
    reload();
    expect(state().pendingChoiceText?.choiceId).toBe('hc_part_noah_close');
    finish();
    expect(state().locationId).toBe('homeward_noah_choice');
    expect(state().log.some(l => l.key === 'romance.noah.kiss_1')).toBe(true);
    reload();
    expect(engine.travelableExits()).toEqual([]);
    expect(engine.choiceViews().find(v => v.choice.id === 'noah_embrace')?.choice.warningKey).toBe('romance.warning.commit');
    expect(choose('noah_embrace', true)).toBe(true);
    expect(state().partnerships?.partners.noah).toBeUndefined();
    expect(state().log.some(l => l.key === 'romance.noah.first_kiss')).toBe(true);
    reload();
    finish();
    const since = state().partnerships!.partners.noah.since;
    expect(state().locationId).toBe('homeward_noah_choice');
    expect(engine.choiceViews().map(v => v.choice.id)).toEqual(['noah_finish_parting']);
    reload();
    expect(state().log.some(l => l.key === 'romance.noah.first_kiss')).toBe(true);
    expect(choose('noah_gently_push')).toBe(false);
    expect(choose('noah_finish_parting')).toBe(true);
    expect(state().locationId).toBe('poplar_station');
    expect(state().npcs.noah.isCompanion).toBe(false);
    expect(state().partnerships!.partners.noah.exposed).toBe(false);
    reload();
    finish();
    expect(state().partnerships!.partners.noah.since).toBe(since);
    expect(renderNpcRowsHtml(reg, state())).toContain('伴侣 · 未公开');
  });

  it('轻推开不会建立关系，好感精确归为45，仍交代初吻并继续返乡', () => {
    crossroads();
    expect(choose('hc_part_noah_close')).toBe(true);
    expect(choose('noah_gently_push', true)).toBe(true);
    expect(state().npcs.noah.attitude).toBe(60);
    reload();
    finish();
    expect(state().npcs.noah.attitude).toBe(45);
    expect(state().npcs.noah.affection).toBe(45);
    expect(state().partnerships?.partners.noah).toBeUndefined();
    expect(state().locationId).toBe('homeward_noah_choice');
    expect(state().log.some(l => l.key === 'romance.noah.first_kiss')).toBe(true);
    expect(choose('noah_embrace')).toBe(false);
    expect(choose('noah_finish_parting')).toBe(true);
    expect(state().locationId).toBe('poplar_station');
    expect(state().player.flags.homecoming_arrived).toBe(true);
  });

  it('诺亚探望支线提供补救入口，不会在主线分别前提前建立关系', () => {
    engine.store.mutate(s => {
      s.locationId = 'qinghe_town';
      s.time = 5 * 1440 + 10 * 60;
      s.player.flags.noah_homeward = true;
      s.quests.npc_visit_noah = { status: 'completed', acceptedAt: 1, completedAt: 2 };
    });
    engine.effects.dispatchOne({ type: 'modifyNpcAttitude', npcId: 'noah', set: 60 });
    expect(choose('romance_noah_accept')).toBe(false);
    engine.store.mutate(s => { s.player.flags.homecoming_arrived = true; });
    expect(choose('romance_noah_accept')).toBe(true);
    expect(state().partnerships?.partners.noah).toBeDefined();
  });

  it('莉娜的个人支线完成后才出现关系选项，好感门槛仍然生效', () => {
    engine.store.mutate(s => { s.locationId = 'dorm_hall'; s.npcs.lina.isCompanion = true; });
    expect(choose('romance_lina_accept')).toBe(false);
    expect(choose('romance_lina_notes_start')).toBe(true);
    engine.store.mutate(s => { s.locationId = 'region_study_room'; });
    expect(choose('romance_lina_notes_finish')).toBe(true);
    expect(state().quests.npc_lina_notes.status).toBe('completed');
    engine.store.mutate(s => { s.locationId = 'dorm_hall'; });
    expect(choose('romance_lina_accept')).toBe(false);
    engine.effects.dispatchOne({ type: 'modifyNpcAttitude', npcId: 'lina', set: 60 });
    expect(choose('romance_lina_accept', true)).toBe(true);
    expect(state().partnerships?.partners.lina).toBeUndefined();
    finish();
    expect(state().partnerships?.partners.lina).toBeDefined();
  });
});

describe('承诺、公开和背叛惩罚', () => {
  it('单一关系公开不会受罚，公开后无法建立第二段关系', () => {
    engine.effects.dispatchOne({ type: 'beginPartnership', npcId: 'noah' });
    engine.effects.dispatchOne({ type: 'exposePartnership', npcId: 'noah' });
    expect(state().partnerships?.partners.noah.exposed).toBe(true);
    expect(state().partnerships?.scandals).toBe(0);
    expect(canBeginPartnership(state(), reg, 'lina')).toBe(false);
    engine.effects.dispatchOne({ type: 'beginPartnership', npcId: 'lina' });
    expect(state().partnerships?.partners.lina).toBeUndefined();
    reload();
    expect(renderNpcRowsHtml(reg, state())).toContain('伴侣 · 已公开');
  });

  it('隐瞒多段关系可持续；公开时清零好感并永久关闭涉事恋爱路线，不移除NPC或主线', () => {
    for (const npcId of ['noah', 'lina']) engine.effects.dispatchOne({ type: 'beginPartnership', npcId });
    expect(Object.keys(state().partnerships!.partners)).toHaveLength(2);
    reload();
    const exposedAt = state().time;
    engine.effects.dispatchOne({ type: 'exposePartnership', npcId: 'noah' });
    const bonds = state().partnerships!;
    expect(bonds.partners).toEqual({});
    expect(bonds.cooldownUntil).toBe(exposedAt + SCANDAL_COOLDOWN_MINUTES);
    expect(bonds.betrayed).toEqual(['noah', 'lina']);
    for (const id of bonds.betrayed) {
      expect(state().npcs[id].attitude).toBe(0);
      expect(state().npcs[id].status).toBe('normal');
      expect(state().npcs[id].permanentlyRemoved).not.toBe(true);
    }
    reload();
    engine.effects.dispatchOne({ type: 'exposePartnership', npcId: 'noah' });
    expect(state().partnerships!.scandals).toBe(1);
    expect(state().partnerships!.cooldownUntil).toBe(bonds.cooldownUntil);
    engine.store.mutate(s => { s.time += 8 * 1440; });
    expect(canBeginPartnership(state(), reg, 'noah')).toBe(false);
    engine.store.mutate(s => { s.locationId = 'oran_south_gate'; });
    expect(choose('hc_plan')).toBe(true);
    expect(state().quests.main_return_home.status).toBe('active');
    expect(renderNpcRowsHtml(reg, state())).toContain('信任破裂');
  });

  it('两位清醒伴侣同时跟随时自动败露，读档不会重复惩罚', () => {
    engine.effects.dispatchOne({ type: 'beginPartnership', npcId: 'noah' });
    engine.effects.dispatchOne({ type: 'beginPartnership', npcId: 'lina' });
    engine.store.mutate(s => {
      s.npcs.noah.isCompanion = s.npcs.lina.isCompanion = true;
      s.partyMembers = ['noah', 'lina'];
    });
    expect(state().partnerships!.scandals).toBe(1);
    expect(state().npcs.noah.isCompanion).toBe(true);
    expect(state().npcs.lina.isCompanion).toBe(true);
    reload();
    expect(state().partnerships!.scandals).toBe(1);
  });
});

describe('临时复课与学习养成', () => {
  function enroll() { expect(choose('academy_enroll')).toBe(true); }

  it('登记正文未读完不接受任务，读档后完成登记，课程出现在成长面板', () => {
    expect(engine.choiceViews().some(v => v.choice.id === 'academy_control_lesson')).toBe(false);
    expect(choose('academy_enroll', true)).toBe(true);
    expect(state().player.flags.academy_enrolled).toBeUndefined();
    reload(); finish();
    expect(state().quests.side_university_studies.status).toBe('active');
    expect(renderAcademicProgress(state())).toContain('魔力回路基础');
    expect(renderAcademicProgress(state())).toContain('0 / 100');
  });

  it('上课受课表和老师在场约束，消耗45分钟，同一门当天不可重复', () => {
    enroll();
    engine.store.mutate(s => { s.time = 5 * 1440 + 12 * 60; });
    expect(choose('academy_circuits_lesson')).toBe(false);
    expect(academicSessionReason(state(), reg, 'circuits', 'lesson')).toContain('13:00');
    engine.store.mutate(s => { s.time += 60; });
    const before = state().time;
    expect(choose('academy_circuits_lesson')).toBe(true);
    expect(state().time).toBe(before + 45);
    expect(courseProgress(state(), 'circuits').knowledge).toBe(20);
    expect(choose('academy_circuits_lesson')).toBe(false);
    reload();
    expect(courseProgress(state(), 'circuits').knowledge).toBe(20);
    expect(choose('academy_circuits_lesson')).toBe(false);
    engine.store.mutate(s => { s.time = 6 * 1440 + 13 * 60; s.npcs.horl.status = 'missing'; });
    expect(choose('academy_circuits_lesson')).toBe(false);
  });

  it('三次日上限跨课程共享，自习跨午夜计入开始日，读档保留知识', () => {
    enroll();
    engine.store.mutate(s => { s.locationId = 'region_study_room'; s.time = 5 * 1440 + 10 * 60; });
    for (const id of ['circuits', 'control', 'fieldcare']) expect(choose(`academy_${id}_study`)).toBe(true);
    engine.store.mutate(s => { s.locationId = 'campus_lecture_hall'; s.time = 5 * 1440 + 13 * 60; });
    expect(choose('academy_circuits_lesson')).toBe(false);
    engine.store.mutate(s => { s.locationId = 'region_study_room'; s.time = 6 * 1440 + 23 * 60 + 45; });
    expect(choose('academy_circuits_study')).toBe(true);
    expect(state().player.flags.course_circuits_study_day).toBe(7);
    expect(choose('academy_circuits_study')).toBe(true);
    expect(state().player.flags.course_circuits_study_day).toBe(8);
    expect(choose('academy_circuits_study')).toBe(false);
    reload();
    expect(courseProgress(state(), 'circuits').knowledge).toBe(30);
  });

  it('考核60门槛，奖励只发一次，已学法术获得熟练度', () => {
    enroll();
    engine.store.mutate(s => { s.player.flags.course_control_knowledge = 59; });
    expect(choose('academy_control_exam')).toBe(false);
    engine.store.mutate(s => { s.player.flags.course_control_knowledge = 60; });
    const mastery = state().spellMastery?.micro_bolt ?? 60;
    expect(choose('academy_control_exam')).toBe(true);
    expect(courseProgress(state(), 'control').passed).toBe(true);
    expect(state().spellMastery!.micro_bolt).toBe(mastery + 10);
    const xp = state().player.flags.rpg_exp;
    reload();
    expect(choose('academy_control_exam')).toBe(false);
    expect(state().player.flags.rpg_exp).toBe(xp);
    expect(renderAcademicProgress(state())).toContain('已通过');
  });

  it('急救考核发放实际用品，三门完成后任务可交回，课程不阻拦返乡', () => {
    enroll();
    engine.store.mutate(s => {
      s.locationId = 'region_clinic_wing'; s.time = 5 * 1440 + 9 * 60;
      s.player.flags.course_fieldcare_knowledge = 60;
    });
    const bandages = getAccessibleItemCount(state(), 'bandage');
    const cures = getAccessibleItemCount(state(), 'fog_cure');
    expect(choose('academy_fieldcare_exam')).toBe(true);
    expect(getAccessibleItemCount(state(), 'bandage')).toBe(bandages + 2);
    expect(getAccessibleItemCount(state(), 'fog_cure')).toBe(cures + 1);
    engine.store.mutate(s => {
      s.player.flags.course_control_passed = s.player.flags.course_circuits_passed = true;
      s.locationId = 'campus_lecture_hall';
    });
    expect(choose('academy_graduate', true)).toBe(true);
    reload(); finish();
    expect(state().quests.side_university_studies.status).toBe('completed');
    engine.store.mutate(s => { s.locationId = 'oran_south_gate'; });
    expect(choose('hc_plan')).toBe(true);
  });
});
