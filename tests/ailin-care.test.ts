import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { getNpcLocation, resolveNpcSchedule } from '../src/core/npc/schedule';
import {
  AILIN_CARE_PROGRESS_FLAG,
  AILIN_CARE_TARGET,
  AILIN_READY_TO_WAKE_FLAG,
  NOAH_AILIN_REPORT_POOL,
  NOAH_AILIN_REPORTS_SEEN_FLAG,
  NOAH_HELPING_AILIN_FLAG,
  SELF_AILIN_VISIT_POOL,
  SELF_AILIN_VISITS_SEEN_FLAG,
  emitNextSelfCareAilinLog,
  parseSeenReportIds,
  pickNextNoahAilinReport,
  pickNextSelfCareVisit,
  runPostSleepAilinCare,
} from '../src/core/systems/ailinCare';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg };
}

function dayTime(day: number, hour: number, minute: number): number {
  return (day - 1) * 1440 + hour * 60 + minute;
}

describe('照应艾琳：亲自帮忙 / 委托诺亚 / 动态时刻表 / 超量不重复小汇报', () => {
  it('亲自去 304 帮忙照应：耗时 20m、每日 1 次、进度满 3 置位可苏醒标记', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 101 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hub';
      s.time = dayTime(3, 14, 0);
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'coma';
    });

    const t0 = engine.store.getState().time;
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_help_ailin_self' })).toBe(true);
    let s = engine.store.getState();
    expect(s.time).toBe(t0 + 20);
    expect(s.player.flags[AILIN_CARE_PROGRESS_FLAG]).toBe(1);
    const firstSeen = parseSeenReportIds(s.player.flags[SELF_AILIN_VISITS_SEEN_FLAG]);
    expect(firstSeen.length).toBe(1);
    expect(firstSeen[0]).not.toBe('s7');
    expect(s.log.some((l) => l.key === `npc.ailin_care.self_${firstSeen[0]}_1`)).toBe(true);
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('hub_help_ailin_self');

    // 再过两天各帮一次 -> 满 3 置位 ailin_ready_to_wake，并触发临近苏醒演出 s7
    engine.store.mutate((st) => {
      st.time = dayTime(4, 14, 0);
      st.player.flags[AILIN_CARE_PROGRESS_FLAG] = AILIN_CARE_TARGET - 1;
    });
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_help_ailin_self' })).toBe(true);
    s = engine.store.getState();
    expect(s.player.flags[AILIN_CARE_PROGRESS_FLAG]).toBe(AILIN_CARE_TARGET);
    expect(s.player.flags[AILIN_READY_TO_WAKE_FLAG]).toBe(true);
    expect(s.log.some((l) => l.key === 'npc.ailin_care.self_s7_1')).toBe(true);
    expect(parseSeenReportIds(s.player.flags[SELF_AILIN_VISITS_SEEN_FLAG])).toContain('s7');
  });

  it('亲自去 304 照应池超量设计（7 条 > 3 天），日常 6 条随机不重复抽取', () => {
    expect(SELF_AILIN_VISIT_POOL.length).toBe(7);
    expect(SELF_AILIN_VISIT_POOL.length).toBeGreaterThan(AILIN_CARE_TARGET);

    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 109 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hub';
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'coma';
      s.player.flags[AILIN_CARE_PROGRESS_FLAG] = 1;
    });

    for (let i = 0; i < 6; i++) {
      emitNextSelfCareAilinLog(engine);
    }
    const seen = parseSeenReportIds(engine.store.getState().player.flags[SELF_AILIN_VISITS_SEEN_FLAG]);
    expect(seen.length).toBe(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen).not.toContain('s7');
    expect(pickNextSelfCareVisit(engine.store.getState(), () => 0.5)).toBeNull();

    // 达阈值后仍可触发 s7
    engine.store.mutate((s) => { s.player.flags[AILIN_CARE_PROGRESS_FLAG] = AILIN_CARE_TARGET; });
    expect(pickNextSelfCareVisit(engine.store.getState(), () => 0)?.id).toBe('s7');
  });

  it('委托诺亚后立即激活 help_care_ailin 动态时刻表，并支持按态度差分回复与随时撤回', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 202 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hub';
      s.time = dayTime(3, 19, 0);
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'coma';
      s.player.flags.noah_awake = true;
      s.npcs.noah.status = 'normal';
      s.npcs.noah.isCompanion = true;
      s.npcs.noah.attitude = 65;
      s.npcs.noah.affection = 65;
      s.npcs.noah.unlockedCaps.cap_friend_60 = true;
    });

    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_delegate_noah_ailin' })).toBe(true);
    let s = engine.store.getState();
    expect(s.player.flags[NOAH_HELPING_AILIN_FLAG]).toBe(true);
    expect(s.npcs.noah.isCompanion).toBe(false);
    expect(s.log.some((l) => l.key === 'npc.ailin_care.delegate_high')).toBe(true);

    // 验证各个时段动态去向
    engine.store.mutate((st) => { st.time = dayTime(4, 9, 30); });
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'noah')).toMatchObject({
      locationId: 'dorm_304',
      ruleId: 'help_care_ailin',
    });
    engine.store.mutate((st) => { st.time = dayTime(4, 11, 15); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('corridor_dorm');
    engine.store.mutate((st) => { st.time = dayTime(4, 11, 45); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hall');
    engine.store.mutate((st) => { st.time = dayTime(4, 14, 30); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_304');
    engine.store.mutate((st) => { st.time = dayTime(4, 19, 30); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hub');

    // 随时撤回委托
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_recall_noah_ailin' })).toBe(true);
    s = engine.store.getState();
    expect(s.player.flags[NOAH_HELPING_AILIN_FLAG]).toBe(false);
    expect(s.log.some((l) => l.key === 'npc.ailin_care.recall')).toBe(true);
    engine.store.mutate((st) => { st.time = dayTime(4, 9, 30); });
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'noah')?.ruleId).toBe('awake_daily');
  });

  it('小汇报池超量设计（8 条 > 3 天），随机不重复抽取，并按态度阈值开放额外汇报', () => {
    expect(NOAH_AILIN_REPORT_POOL.length).toBe(8);
    expect(NOAH_AILIN_REPORT_POOL.length).toBeGreaterThan(AILIN_CARE_TARGET);

    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 303 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hub';
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'coma';
      s.player.flags.noah_awake = true;
      s.npcs.noah.status = 'normal';
      s.player.flags[NOAH_HELPING_AILIN_FLAG] = true;
      s.npcs.noah.attitude = 40;
      s.npcs.noah.affection = 40;
    });

    // 低态度连续推进 6 次：6 条（r1~r5 + r7）全部不重复，且不包含 r6/r8
    for (let i = 0; i < 6; i++) {
      runPostSleepAilinCare(engine);
    }
    const lowSeen = parseSeenReportIds(engine.store.getState().player.flags[NOAH_AILIN_REPORTS_SEEN_FLAG]);
    expect(lowSeen.length).toBe(6);
    expect(new Set(lowSeen).size).toBe(6);
    expect(lowSeen).not.toContain('r6');
    expect(lowSeen).not.toContain('r8');
    expect(lowSeen).toContain('r7');
    expect(engine.store.getState().player.flags[AILIN_READY_TO_WAKE_FLAG]).toBe(true);

    // 提升态度到 >= 60 且未持有手链时：只开放 r8，不开放 r6
    engine.store.mutate((s) => {
      s.npcs.noah.attitude = 65;
      s.npcs.noah.affection = 65;
      s.npcs.noah.unlockedCaps.cap_friend_60 = true;
    });
    expect(pickNextNoahAilinReport(engine.store.getState(), () => 0)?.id).toBe('r8');

    // 持有莉娜编的手链后：可抽到 r6，触发后挂出回复选项「这个是莉娜送我的」
    engine.store.mutate((s) => {
      s.inventory.lina_braided_bracelet = 1;
    });
    expect(pickNextNoahAilinReport(engine.store.getState(), () => 0)?.id).toBe('r6');
    runPostSleepAilinCare(engine);
    runPostSleepAilinCare(engine);
    const allSeen = parseSeenReportIds(engine.store.getState().player.flags[NOAH_AILIN_REPORTS_SEEN_FLAG]);
    expect(allSeen.length).toBe(8);
    expect(new Set(allSeen).size).toBe(8);
    expect(pickNextNoahAilinReport(engine.store.getState(), () => 0.5)).toBeNull();
    expect(engine.choiceViews().map((v) => v.choice.id)).toContain('hub_explain_bracelet_to_noah');
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_explain_bracelet_to_noah' })).toBe(true);
    expect(engine.store.getState().log.some((l) => l.key === 'npc.ailin_care.explain_bracelet_1')).toBe(true);
    expect(engine.store.getState().log.some((l) => l.key === 'npc.ailin_care.explain_bracelet_2')).toBe(true);
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('hub_explain_bracelet_to_noah');

    // 艾琳苏醒后自动清理委托标记
    engine.store.mutate((s) => { s.npcs.ailin.status = 'normal'; });
    runPostSleepAilinCare(engine);
    expect(engine.store.getState().player.flags[NOAH_HELPING_AILIN_FLAG]).toBe(false);
  });
});
