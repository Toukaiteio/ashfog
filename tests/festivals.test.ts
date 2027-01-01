import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import type { GameState } from '../src/core/types';
import { calendarDate, calendarTime, DAYS_PER_YEAR, MONTH_DAYS } from '../src/core/calendar';
import { currentFestival, festivalActivityReason, festivalKey, upcomingFestivals, FESTIVALS, FESTIVAL_LOCATION_GATES, festivalLocationScene } from '../src/core/systems/festivals';
import { renderCalendarTimeHtml, renderFestivalCalendarHtml } from '../src/ui/FestivalCalendar';
import { renderFestivalSceneHtml } from '../src/ui/FestivalSceneView';

describe('游戏内日历', () => {
  it('旅途从9月1日开始，午夜与跨月、跨年均使用游戏分钟数', () => {
    expect(calendarDate(0)).toMatchObject({ year: 1, month: 9, day: 1, gameDay: 1 });
    expect(calendarDate(1439)).toMatchObject({ month: 9, day: 1 });
    expect(calendarDate(1440)).toMatchObject({ month: 9, day: 2, gameDay: 2 });
    expect(calendarDate(30 * 1440)).toMatchObject({ year: 1, month: 10, day: 1, gameDay: 31 });
    expect(calendarDate(calendarTime(1, 12, 31) + 1439)).toMatchObject({ year: 1, month: 12, day: 31 });
    expect(calendarDate(calendarTime(1, 12, 31) + 1440)).toMatchObject({ year: 2, month: 1, day: 1 });
  });
  it('每月首尾可逆，第二年和多年后的节日不漂移', () => {
    for (const year of [2, 3, 10]) for (let month = 1; month <= 12; month++) {
      for (const day of [1, MONTH_DAYS[month - 1]]) {
        expect(calendarDate(calendarTime(year, month, day))).toMatchObject({ year, month, day });
      }
    }
    expect(calendarTime(2, 9, 7) - calendarTime(1, 9, 7)).toBe(DAYS_PER_YEAR * 1440);
    expect(() => calendarTime(1, 2, 29)).toThrow(RangeError);
    expect(() => calendarTime(0, 9, 1)).toThrow(RangeError);
    expect(() => calendarTime(1, 13, 1)).toThrow(RangeError);
  });
  it('节日按月日出现，预告包含今天，过期后排到下一年', () => {
    const day = calendarTime(1, 9, 7);
    expect(currentFestival(day)?.id).toBe('welcome');
    expect(currentFestival(day - 1)).toBeUndefined();
    expect(upcomingFestivals(day)[0]).toMatchObject({ id: 'welcome', year: 1, daysAway: 0 });
    expect(upcomingFestivals(day + 1440)[0]).toMatchObject({ id: 'starlight', year: 1, daysAway: 7 });
    expect(upcomingFestivals(day + 1440).find(f => f.id === 'welcome')).toMatchObject({ year: 2, daysAway: 364 });
  });
});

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
const at = (month: number, day: number, hour = 13, year = 1) => engine.store.mutate(s => {
  s.time = calendarTime(year, month, day) + hour * 60;
});
const attitude = (npcId: string, value: number) => engine.effects.dispatchOne({ type: 'modifyNpcAttitude', npcId, set: value });

beforeEach(() => {
  saves = new SaveManager(new MemoryStorageAdapter(), reg);
  engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 83 });
  engine.store.mutate(s => {
    s.phase = 'world'; s.locationId = 'dorm_hall'; s.time = calendarTime(1, 9, 6) + 13 * 60;
    s.player.flags.prologue_completed = s.player.flags.campus_restored = s.player.flags.noah_awake = true;
    for (const id of ['noah', 'lina']) { s.npcs[id].met = true; s.npcs[id].status = 'normal'; s.npcs[id].isCompanion = false; }
    s.npcs.noah.isCompanion = true;
    s.dormLampFuelHours = 72; s.stats.hp = s.stats.aether = 80; s.stats.hunger = s.stats.thirst = 35;
  });
});
afterEach(() => engine.stop());

describe('节日到来、活动和存档', () => {
  it('平日隐藏节日选项，当日出现；未结识或永久离场的人物不会提前出现', () => {
    expect(engine.choiceViews().some(v => v.choice.id.startsWith('festival_'))).toBe(false);
    at(9, 7);
    expect(engine.choiceViews().some(v => v.choice.id === 'festival_welcome_celebrate')).toBe(true);
    engine.store.mutate(s => { s.npcs.lina.met = false; s.npcs.noah.permanentlyRemoved = true; });
    expect(engine.choiceViews().filter(v => v.choice.id.startsWith('festival_')).map(v => v.choice.id)).toEqual(['festival_welcome_celebrate']);
  });
  it('当日通知每年仅一次，重复刷新与读档不重播，跳过日期不补播过期通知', () => {
    at(9, 8);
    expect(state().festivals?.noticed).toBeUndefined();
    at(9, 15, 8);
    expect(state().festivals?.noticed).toEqual(['1:starlight']);
    engine.store.mutate(s => { s.time += 1; });
    reload();
    expect(state().log.filter(l => l.key === 'festival.today')).toHaveLength(1);
    at(9, 15, 8, 2);
    expect(state().festivals?.noticed).toEqual(['1:starlight', '2:starlight']);
  });
  it('关键对白中延后通知且不可过节，结束后再提示，不打断原剧情', () => {
    engine.store.mutate(s => { s.player.flags.horl_intro_open = true; s.time = calendarTime(1, 9, 7) + 13 * 60; });
    expect(state().festivals?.noticed).toBeUndefined();
    expect(choose('festival_welcome_celebrate')).toBe(false);
    engine.store.mutate(s => { s.player.flags.horl_intro_open = false; });
    expect(state().festivals?.noticed).toEqual(['1:welcome']);
    expect(choose('festival_welcome_celebrate')).toBe(true);
  });
  it('庆祝需要正确时段与安全地点，丰穗节不提供约会', () => {
    at(10, 1, 8);
    expect(choose('festival_harvest_celebrate')).toBe(false);
    at(10, 1, 9);
    expect(engine.choiceViews().some(v => v.choice.id.includes('harvest_date'))).toBe(false);
    engine.store.mutate(s => { s.locationId = 'central_plaza'; s.player.flags.campus_restored = false; });
    expect(choose('festival_harvest_celebrate')).toBe(false);
    engine.store.mutate(s => { s.locationId = 'dorm_hall'; s.dormLampFuelHours = 0; });
    expect(choose('festival_harvest_celebrate')).toBe(false);
    engine.store.mutate(s => { s.dormLampFuelHours = 2; });
    expect(choose('festival_harvest_celebrate')).toBe(true);
  });
  it('庆祝正文读完才奖励；存档保留进行状态，换地点和读档不能重复领取', () => {
    at(10, 1);
    const startTime = state().time;
    const intel = structuredClone(state().regionIntel);
    expect(choose('festival_harvest_celebrate', true)).toBe(true);
    expect(state().time).toBe(startTime + 30);
    expect(state().festivals?.events['1:harvest']).toBeUndefined();
    expect(state().festivals?.pending?.kind).toBe('celebrate');
    reload();
    const hunger = state().stats.hunger; const thirst = state().stats.thirst;
    finish();
    expect(state().stats.hunger).toBe(hunger + 12);
    expect(state().stats.thirst).toBe(thirst + 8);
    expect(state().festivals?.events['1:harvest'].celebratedAt).toBe(startTime);
    expect(state().regionIntel).toEqual(intel);
    reload();
    const rewarded = state().stats.hunger;
    finish();
    engine.store.mutate(s => { s.locationId = 'campus_canteen'; });
    expect(choose('festival_harvest_celebrate')).toBe(false);
    expect(state().stats.hunger).toBe(rewarded);
  });
});

describe('节日约会与关系系统', () => {
  it('好感40可邀请未交往角色，39不可；约会不建立关系或改写诺亚的初吻节点', () => {
    at(9, 7);
    attitude('noah', 39);
    expect(choose('festival_welcome_date_noah')).toBe(false);
    attitude('noah', 40);
    expect(choose('festival_welcome_date_noah', true)).toBe(true);
    expect(state().time % 1440).toBe(14 * 60);
    expect(state().npcs.noah.attitude).toBe(40);
    reload(); finish();
    expect(state().npcs.noah.attitude).toBe(45);
    expect(state().partnerships?.partners.noah).toBeUndefined();
    expect(state().player.flags.noah_parting_answered).toBeUndefined();
    expect(state().log.some(l => l.key === 'festival.date_end.friend')).toBe(true);
  });
  it('角色必须在场、清醒且可活动，不从青河镇远程邀请，不唤醒昏迷角色', () => {
    at(9, 7); attitude('noah', 60);
    engine.store.mutate(s => { s.npcs.noah.isCompanion = false; s.player.flags.noah_homeward = true; });
    expect(choose('festival_welcome_date_noah')).toBe(false);
    engine.store.mutate(s => { s.locationId = 'qinghe_town'; s.player.flags.qinghe_arrived = true; });
    expect(choose('festival_welcome_date_noah')).toBe(true);
    at(9, 15, 23);
    engine.store.mutate(s => { s.locationId = 'dorm_hall'; s.npcs.noah.isCompanion = true; });
    expect(festivalActivityReason(state(), reg, { festivalId: 'starlight', kind: 'date', npcId: 'noah' })).toBe(reg.t('festival.reason.sleeping'));
    at(9, 15, 18);
    engine.store.mutate(s => { s.npcs.noah.status = 'coma'; });
    expect(choose('festival_starlight_date_noah')).toBe(false);
  });
  it('每个节日每年只邀一人，换地点不能改选；公共庆祝独立，下一年重新开放', () => {
    at(9, 7); attitude('noah', 40); attitude('lina', 40);
    expect(choose('festival_welcome_date_noah')).toBe(true);
    expect(choose('festival_welcome_date_lina')).toBe(false);
    expect(choose('festival_welcome_celebrate')).toBe(true);
    engine.store.mutate(s => { s.locationId = 'campus_canteen'; s.npcs.lina.isCompanion = true; });
    expect(choose('festival_welcome_date_lina')).toBe(false);
    at(9, 7, 13, 2);
    expect(choose('festival_welcome_date_lina')).toBe(true);
    expect(state().festivals?.events['1:welcome'].date?.npcId).toBe('noah');
    expect(state().festivals?.events['2:welcome'].date?.npcId).toBe('lina');
  });
  it('守岁跨午夜并跨年后读档，仍结算到开始年份，不占用下一年', () => {
    at(12, 31, 23); attitude('lina', 40);
    engine.store.mutate(s => { s.npcs.lina.isCompanion = true; });
    const started = state().time;
    expect(choose('festival_year_end_date_lina', true)).toBe(true);
    expect(calendarDate(state().time)).toMatchObject({ year: 2, month: 1, day: 1 });
    expect(state().festivals?.pending?.key).toBe('1:year_end');
    reload(); finish();
    expect(state().festivals?.events['1:year_end'].date).toEqual({ npcId: 'lina', startedAt: started });
    expect(state().festivals?.events['2:year_end']).toBeUndefined();
    expect(state().npcs.lina.attitude).toBe(45);
    reload(); finish();
    expect(state().npcs.lina.attitude).toBe(45);
    at(12, 31, 23, 2);
    expect(choose('festival_year_end_date_lina')).toBe(true);
    expect(state().festivals?.events['2:year_end'].date?.npcId).toBe('lina');
  });
  it('有伴侣时仅可约伴侣，隐瞒状态不会被一次普通约会自动改为公开', () => {
    at(9, 7); attitude('noah', 60); attitude('lina', 60);
    engine.effects.dispatchOne({ type: 'beginPartnership', npcId: 'noah' });
    expect(choose('festival_welcome_date_lina')).toBe(false);
    expect(choose('festival_welcome_date_noah')).toBe(true);
    expect(state().partnerships?.partners.noah.exposed).toBe(false);
    expect(state().log.some(l => l.key === 'festival.date_end.partner')).toBe(true);
  });
  it('已破裂的恋爱路线和七天冷却仍限制约会，普通庆祝不受影响', () => {
    at(9, 7); attitude('noah', 60);
    engine.store.mutate(s => { s.partnerships = { partners: {}, betrayed: ['noah'], cooldownUntil: s.time + 7 * 1440, scandals: 1 }; });
    expect(choose('festival_welcome_date_noah')).toBe(false);
    expect(choose('festival_welcome_celebrate')).toBe(true);
    attitude('lina', 60);
    expect(choose('festival_welcome_date_lina')).toBe(false);
    engine.store.mutate(s => { s.partnerships!.cooldownUntil = 0; });
    expect(choose('festival_welcome_date_noah')).toBe(false);
  });
  it('直接派发过期活动也不能绕过门槛或取得奖励', () => {
    const before = { time: state().time, hunger: state().stats.hunger, attitude: state().npcs.noah.attitude };
    engine.effects.dispatch([{ type: 'startFestivalActivity', festivalId: 'welcome', kind: 'date', npcId: 'noah' }, { type: 'finishFestivalActivity' }]);
    expect(state().festivals?.pending).toBeUndefined();
    expect({ time: state().time, hunger: state().stats.hunger, attitude: state().npcs.noah.attitude }).toEqual(before);
  });
});

describe('日历呈现与旧存档', () => {
  it('展示节日日期、预告和活动记录，日历不会显示文案key', () => {
    at(9, 7); attitude('noah', 40);
    expect(renderCalendarTimeHtml(reg, state())).toContain('迎新日');
    expect(choose('festival_welcome_date_noah')).toBe(true);
    const html = renderFestivalCalendarHtml(reg, state());
    expect(html).toContain('奥兰历 1 年 9 月 7 日');
    expect(html).toContain('今年已与诺亚约会');
    expect(html).toContain('星灯夜');
    expect(html).not.toContain('festival.calendar.');
  });
  it('旧存档无需新字段即可读取，日期与节日从原有time推导', () => {
    at(9, 7);
    engine.store.mutate(s => { delete s.festivals; delete s.partnerships; });
    // 清掉字段后引擎会补回今日通知；直接从旧形状快照验证序列化兼容。
    const legacy: GameState = structuredClone(state()); delete legacy.festivals; delete legacy.partnerships;
    saves.save('manual_1', legacy);
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(currentFestival(state().time)?.id).toBe('welcome');
    expect(state().festivals?.noticed).toEqual([festivalKey(state().time, 'welcome')]);
    expect(state().festivals?.events).toEqual({});
  });
});

describe('全年节日扩展与驱雾后的地点景象', () => {
  it('全年16个节日覆盖每个月，日期不重复，公共活动与约会均有完整文案', () => {
    expect(FESTIVALS).toHaveLength(16);
    expect(new Set(FESTIVALS.map(f => f.month)).size).toBe(12);
    expect(new Set(FESTIVALS.map(f => `${f.month}/${f.day}`)).size).toBe(16);
    for (const f of FESTIVALS) {
      const time = calendarTime(2, f.month, f.day) + f.start;
      expect(currentFestival(time)?.id).toBe(f.id);
      expect(upcomingFestivals(time)[0]).toMatchObject({ id: f.id, daysAway: 0 });
      for (const key of ['name', 'desc', 'celebrate', 'celebrate_action', ...(f.dateMinutes ? ['date_open', 'noah', 'lina', 'date_noah', 'date_lina'] : [])]) {
        expect(reg.t(`festival.${f.id}.${key}`)).not.toBe(`festival.${f.id}.${key}`);
      }
    }
  });

  it('新加入的新芽节可约会、巧工日仅提供公共活动，沿用每年一次记录', () => {
    at(3, 12, 12, 2); attitude('noah', 40);
    expect(choose('festival_spring_date_noah', true)).toBe(true);
    expect(state().log.some(l => l.key === 'festival.spring.noah')).toBe(true);
    reload(); finish();
    expect(state().festivals?.events['2:spring'].date?.npcId).toBe('noah');
    expect(choose('festival_spring_date_noah')).toBe(false);
    at(5, 16, 12, 2);
    expect(engine.choiceViews().some(v => v.choice.id.includes('craft_date'))).toBe(false);
    expect(choose('festival_craft_celebrate')).toBe(true);
    expect(state().festivals?.events['2:craft'].celebratedAt).toBeDefined();
  });

  it('所有16个节日在8处地点都有各自文案，地点之间不复用同一段话', () => {
    const paragraphs = new Set<string>();
    for (const f of FESTIVALS) {
      at(f.month, f.day, 13, 2);
      for (const [nodeId, flag] of Object.entries(FESTIVAL_LOCATION_GATES)) {
        engine.store.mutate(s => { s.locationId = nodeId; s.player.flags[flag] = true; });
        const scene = festivalLocationScene(state(), reg);
        expect(scene).toEqual({ festivalId: f.id, key: `festival_places.${f.id}.${nodeId}` });
        const paragraph = reg.t(scene!.key);
        expect(paragraph.length).toBeGreaterThan(25);
        expect(paragraph).not.toContain('festival_places.');
        paragraphs.add(paragraph);
      }
    }
    expect(paragraphs.size).toBe(128);
  });

  it('校园未驱雾时，即便个别灯已修好也不会显示恢复后的节庆景象', () => {
    at(9, 15, 18);
    engine.store.mutate(s => {
      s.player.flags.campus_restored = false; s.player.flags.fountain_bed_fixed = true;
      s.player.flags.lecture_array_fixed = true; s.dormLampFuelHours = 72;
    });
    for (const [nodeId, flag] of Object.entries(FESTIVAL_LOCATION_GATES)) {
      if (flag !== 'campus_restored') continue;
      engine.store.mutate(s => { s.locationId = nodeId; });
      expect(festivalLocationScene(state(), reg)).toBeNull();
      expect(renderFestivalSceneHtml(reg, state())).toBe('');
    }
    engine.store.mutate(s => { s.player.flags.campus_restored = true; });
    expect(renderFestivalSceneHtml(reg, state())).toContain('星灯夜');
  });

  it('校园与白杨镇的驱雾条件独立，图书馆临时庇护不会被当成镇子已经恢复', () => {
    at(9, 15, 18);
    engine.store.mutate(s => { s.player.flags.poplar_restored = false; });
    for (const nodeId of ['poplar_market', 'poplar_library', 'poplar_home']) {
      engine.store.mutate(s => { s.locationId = nodeId; });
      expect(festivalLocationScene(state(), reg)).toBeNull();
    }
    engine.store.mutate(s => { s.player.flags.campus_restored = false; s.player.flags.poplar_restored = true; });
    expect(renderFestivalSceneHtml(reg, state())).toContain('家里窗台');
    engine.store.mutate(s => { s.locationId = 'qinghe_town'; s.player.flags.qinghe_arrived = true; });
    expect(festivalLocationScene(state(), reg)).toBeNull();
  });

  it('同一地点跨日、恢复供魔和读档立即切换景象，不追加或改写剧情日志', () => {
    at(9, 14, 23);
    const before = structuredClone(state().log);
    expect(renderFestivalSceneHtml(reg, state())).toBe('');
    at(9, 15, 0);
    const html = renderFestivalSceneHtml(reg, state());
    expect(html).toContain('大厅窗台');
    expect(html).toContain('星灯夜');
    // 只允许节日当天通知新增一条，反复渲染景象不会写历史记录。
    const logCount = state().log.length;
    for (let i = 0; i < 3; i++) expect(renderFestivalSceneHtml(reg, state())).toBe(html);
    expect(state().log.length).toBe(logCount);
    expect(state().log.slice(0, before.length)).toEqual(before);
    reload();
    expect(renderFestivalSceneHtml(reg, state())).toBe(html);
    at(9, 16, 0);
    expect(renderFestivalSceneHtml(reg, state())).toBe('');
  });

  it('关键对白和节日正文中隐藏地点景象，离开后恢复，不覆盖节点正文或选项', () => {
    at(9, 15, 18);
    const node = reg.nodes.get('dorm_hall');
    const textKeys = [...node.textKeys];
    const choices = node.choices.map(c => c.id);
    engine.store.mutate(s => { s.player.flags.horl_intro_open = true; });
    expect(renderFestivalSceneHtml(reg, state())).toBe('');
    engine.store.mutate(s => { s.player.flags.horl_intro_open = false; });
    expect(renderFestivalSceneHtml(reg, state())).toContain('星灯夜');
    attitude('noah', 40);
    expect(choose('festival_starlight_date_noah', true)).toBe(true);
    expect(renderFestivalSceneHtml(reg, state())).toBe('');
    finish();
    expect(renderFestivalSceneHtml(reg, state())).toContain('星灯夜');
    expect(reg.nodes.get('dorm_hall').textKeys).toEqual(textKeys);
    expect(reg.nodes.get('dorm_hall').choices.map(c => c.id)).toEqual(choices);
  });

  it('跨年后守岁景象切换为晨钟节，两日活动次数彼此独立', () => {
    at(12, 31, 23);
    expect(renderFestivalSceneHtml(reg, state())).toContain('守岁夜');
    engine.store.mutate(s => { s.npcs.lina.isCompanion = true; });
    attitude('lina', 40);
    expect(choose('festival_year_end_date_lina', true)).toBe(true);
    reload(); finish();
    expect(renderFestivalSceneHtml(reg, state())).toContain('晨钟节');
    at(1, 1, 10, 2);
    expect(choose('festival_new_dawn_celebrate')).toBe(true);
    expect(state().festivals?.events['1:year_end'].date?.npcId).toBe('lina');
    expect(state().festivals?.events['2:new_dawn'].celebratedAt).toBeDefined();
  });
});
