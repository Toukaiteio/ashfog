import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
  applyAttitudeDelta,
  applyDailyAttitudeDecay,
  createDefaultUnlockedCaps,
  getAttitudeDisplayInfo,
  getAttitudeLabelKey,
  getAttitudeStageId,
  getEffectiveAttitudeCap,
  modifyNpcAttitude as standaloneModifyAttitude,
  registerAttitudeConfigOverride,
  resetAttitudeConfigOverrides,
  unlockNpcCapRuntime,
} from '../src/core';
import type { NpcRuntimeState } from '../src/core';
import { renderNpcRowsHtml } from '../src/ui/npcView';
import { renderAttitudeMeterHtml } from '../src/ui/attitudeView';

function makeRuntime(attitude = 15, caps = createDefaultUnlockedCaps()): NpcRuntimeState {
  return {
    id: 'noah',
    met: true,
    attitude,
    attitudeStage: 'friend',
    unlockedCaps: caps,
    affection: Math.floor(attitude),
    relationship: 'friend',
    isCompanion: false,
    status: 'normal',
    permanentlyRemoved: false,
    flags: {},
  };
}

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 51 });
  engine.effects.dispatch([
    { type: 'setNpcMet', npcId: 'noah', met: true },
    { type: 'setNpcStatus', npcId: 'noah', status: 'normal' },
    { type: 'gotoNode', nodeId: 'dorm_hub' },
    { type: 'setTime', minutes: 1200 }, // 第 1 天 20:00（入夜）
  ]);
  return { engine, reg, storage, saves };
}

describe('单向态度阶段系统：阶段 / 上限锁 / 倍率 / 衰减 / 降阶', () => {
  it('阶段与细分：0~19 陌生 / 20~39 熟识 / 40~60 朋友 / 朋友之上 / 喜欢 / 爱慕，受上限锁约束', () => {
    // 纯数值阶段（默认解锁全部上限时）
    expect(getAttitudeStageId(0, { cap_friend_60: true, cap_like_95: true })).toBe('friend');
    expect(getAttitudeStageId(59.9, { cap_friend_60: true, cap_like_95: true })).toBe('friend');
    expect(getAttitudeStageId(60, { cap_friend_60: true, cap_like_95: true })).toBe('above_friend');
    expect(getAttitudeStageId(69.9, { cap_friend_60: true, cap_like_95: true })).toBe('above_friend');
    expect(getAttitudeStageId(70, { cap_friend_60: true, cap_like_95: true })).toBe('like');
    expect(getAttitudeStageId(94.9, { cap_friend_60: true, cap_like_95: true })).toBe('like');
    expect(getAttitudeStageId(95, { cap_friend_60: true, cap_like_95: true })).toBe('adore');
    expect(getAttitudeStageId(100, { cap_friend_60: true, cap_like_95: true })).toBe('adore');

    // 上限锁感知：未解锁 60 锁停在朋友；解锁 60 锁后 60 进入朋友之上；未解锁 95 锁停在喜欢
    const locked = { cap_friend_60: false, cap_like_95: false };
    expect(getAttitudeStageId(60, locked)).toBe('friend');
    expect(getAttitudeStageId(60, { cap_friend_60: true, cap_like_95: false })).toBe('above_friend');
    expect(getAttitudeStageId(70, { cap_friend_60: true, cap_like_95: false })).toBe('like');
    expect(getAttitudeStageId(95, { cap_friend_60: true, cap_like_95: false })).toBe('like');
    expect(getAttitudeStageId(95, { cap_friend_60: true, cap_like_95: true })).toBe('adore');

    // 细分标签 key
    expect(getAttitudeLabelKey(0)).toBe('attitude.stages.stranger');
    expect(getAttitudeLabelKey(19)).toBe('attitude.stages.stranger');
    expect(getAttitudeLabelKey(20)).toBe('attitude.stages.acquaintance');
    expect(getAttitudeLabelKey(39)).toBe('attitude.stages.acquaintance');
    expect(getAttitudeLabelKey(40)).toBe('attitude.stages.friend');
    expect(getAttitudeLabelKey(60)).toBe('attitude.stages.friend');
    expect(getAttitudeLabelKey(60, { cap_friend_60: true, cap_like_95: false })).toBe('attitude.stages.above_friend');
    expect(getAttitudeLabelKey(70, { cap_friend_60: true, cap_like_95: false })).toBe('attitude.stages.like');
    expect(getAttitudeLabelKey(95, { cap_friend_60: true, cap_like_95: true })).toBe('attitude.stages.adore');
  });

  it('上限截断：未解锁 60 锁封顶 60；仅解锁 60 锁封顶 95 且不顺延解锁 95 锁；全解锁封顶 100', () => {
    const caps = createDefaultUnlockedCaps();
    expect(getEffectiveAttitudeCap(caps)).toBe(60);
    expect(getEffectiveAttitudeCap({ cap_friend_60: true, cap_like_95: false })).toBe(95);
    expect(getEffectiveAttitudeCap({ cap_friend_60: true, cap_like_95: true })).toBe(100);

    const rt = makeRuntime(15);
    let res = applyAttitudeDelta(rt, 100);
    expect(res.after).toBe(60);
    expect(rt.unlockedCaps).toEqual({ cap_friend_60: false, cap_like_95: false });
    expect(rt.relationship).toBe('friend');

    const unlocked = unlockNpcCapRuntime(rt, 'cap_friend_60');
    expect(unlocked.newlyUnlocked).toBe(true);
    expect(rt.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(rt.attitudeStage).toBe('above_friend');

    res = applyAttitudeDelta(rt, 100);
    expect(res.after).toBe(95);
    expect(res.afterStage).toBe('like');
    expect(rt.unlockedCaps.cap_like_95).toBe(false);
  });

  it('增益/减损倍率：朋友之上 +15%；喜欢/爱慕增益 -35%、减损 +35%；内部保留小数 UI 取 floor', () => {
    // 朋友之上：60 + 10 * 1.15 = 71.5
    const rt = makeRuntime(60, { cap_friend_60: true, cap_like_95: false });
    let res = applyAttitudeDelta(rt, 10);
    expect(res.beforeStage).toBe('above_friend');
    expect(res.after).toBeCloseTo(71.5, 4);
    expect(rt.attitude).toBeCloseTo(71.5, 4);
    expect(rt.affection).toBe(71);
    expect(res.afterStage).toBe('like');

    // 喜欢阶段增益 0.65：70 + 10*0.65 = 76.5
    const rtLike = makeRuntime(70, { cap_friend_60: true, cap_like_95: false });
    res = applyAttitudeDelta(rtLike, 10);
    expect(res.after).toBeCloseTo(76.5, 4);
    // 喜欢阶段减损 1.35 且不可降阶：70 + (-10*1.35) = 56.5 -> 阶段下限 70 托底
    res = applyAttitudeDelta(rtLike, -10);
    expect(res.after).toBe(70);
    expect(res.afterStage).toBe('like');

    // 喜欢阶段可降阶：76.5 - 10*1.35 = 63 -> 朋友之上
    const rtDemote = makeRuntime(76.5, { cap_friend_60: true, cap_like_95: false });
    res = applyAttitudeDelta(rtDemote, -10, { canDemote: true, source: 'test' });
    expect(res.after).toBeCloseTo(63, 4);
    expect(res.afterStage).toBe('above_friend');
    expect(rtDemote.unlockedCaps.cap_friend_60).toBe(true);

    // 爱慕阶段同样 0.65 / 1.35
    const rtAdore = makeRuntime(95, { cap_friend_60: true, cap_like_95: true });
    res = applyAttitudeDelta(rtAdore, 10);
    expect(res.after).toBeCloseTo(100, 4);
    const rtAdore2 = makeRuntime(100, { cap_friend_60: true, cap_like_95: true });
    res = applyAttitudeDelta(rtAdore2, -10);
    expect(res.after).toBe(95); // 不可降阶，托底 adore 下限 95
  });

  it('预解锁：value < 60 时解锁 cap_friend_60 立即记录，之后升至 60 顺滑进入朋友之上', () => {
    const { engine } = makeEngine();
    engine.modifyNpcAttitude('noah', 40); // 15 -> 55
    expect(engine.store.getState().npcs.noah.attitude).toBe(55);
    expect(engine.unlockNpcCap('noah', 'cap_friend_60')).toBe(true);
    const s = engine.store.getState();
    expect(s.npcs.noah.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(s.npcs.noah.attitudeStage).toBe('friend');
    // 55 + 5 = 60 且锁已解锁 → 直接进入朋友之上
    engine.modifyNpcAttitude('noah', 5);
    expect(engine.store.getState().npcs.noah.attitude).toBe(60);
    expect(engine.store.getState().npcs.noah.attitudeStage).toBe('above_friend');
    expect(engine.store.getState().npcs.noah.unlockedCaps.cap_like_95).toBe(false);
  });

  it('每日自然衰减：仅存活且朋友之上阶段 -2/天，严格停在 60 不降阶；其他阶段与死亡不衰减', () => {
    const above = makeRuntime(65, { cap_friend_60: true, cap_like_95: false });
    let d = applyDailyAttitudeDecay(above, 1);
    expect(d).toMatchObject({ changed: true, before: 65, after: 63 });
    d = applyDailyAttitudeDecay(above, 10);
    expect(d.after).toBe(60);
    expect(d.changed).toBe(true);
    expect(above.attitude).toBe(60);
    expect(above.attitudeStage).toBe('above_friend');
    expect(above.unlockedCaps.cap_friend_60).toBe(true);

    const friend = makeRuntime(45, createDefaultUnlockedCaps());
    expect(applyDailyAttitudeDecay(friend, 5).changed).toBe(false);
    expect(friend.attitude).toBe(45);

    const like = makeRuntime(80, { cap_friend_60: true, cap_like_95: false });
    expect(applyDailyAttitudeDecay(like, 5).changed).toBe(false);
    expect(like.attitude).toBe(80);

    const dead = makeRuntime(65, { cap_friend_60: true, cap_like_95: false });
    dead.status = 'dead';
    expect(applyDailyAttitudeDecay(dead, 5).changed).toBe(false);
    expect(dead.attitude).toBe(65);
  });

  it('跨天结算钩子 onDayAdvance：sleepUntilMorning / advanceTime 跨天触发，朋友之上停在 60 不降阶', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      const n = s.npcs.noah;
      n.attitude = 65;
      n.attitudeStage = 'above_friend';
      n.relationship = 'above_friend';
      n.affection = 65;
      n.unlockedCaps = { cap_friend_60: true, cap_like_95: false };
    });
    expect(engine.store.getState().npcs.noah.attitude).toBe(65);
    // sleepUntilMorning 跨天（+1 天）：-2 -> 63
    engine.effects.dispatch([{ type: 'sleepUntilMorning' }]);
    expect(engine.store.getState().npcs.noah.attitude).toBe(63);
    // advanceTime 跨 2 天：63 -> 60（绝不低于 60，不降阶）
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 1440 * 2 }]);
    const s = engine.store.getState();
    expect(s.npcs.noah.attitude).toBe(60);
    expect(s.npcs.noah.attitudeStage).toBe('above_friend');
    expect(s.npcs.noah.unlockedCaps.cap_friend_60).toBe(true);
    // 直接调用 engine.onDayAdvance 也保持下限
    engine.onDayAdvance(3);
    expect(engine.store.getState().npcs.noah.attitude).toBe(60);
  });

  it('canDemote 降阶：喜欢→朋友之上保留 60 锁；跌破 60 回朋友并重新锁定 cap_friend_60；无 canDemote 不降阶', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      const n = s.npcs.noah;
      n.attitude = 80;
      n.attitudeStage = 'like';
      n.relationship = 'like';
      n.affection = 80;
      n.unlockedCaps = { cap_friend_60: true, cap_like_95: false };
    });
    // 无 canDemote：80 - 10*1.35 = 66.5 → 托底在喜欢下限 70
    let res = engine.modifyNpcAttitude('noah', -10);
    expect(res?.after).toBe(70);
    expect(engine.store.getState().npcs.noah.attitudeStage).toBe('like');

    // canDemote：70 - 10*1.35 = 56.5 → 86? 实际 70-13.5=56.5 <60：回朋友并重新锁定 cap_friend_60
    res = engine.modifyNpcAttitude('noah', -10, { canDemote: true, source: 'test_hurt' });
    expect(res?.after).toBeCloseTo(56.5, 4);
    expect(res?.demoted).toBe(true);
    expect(res?.capRelocked).toContain('cap_friend_60');
    const n = engine.store.getState().npcs.noah;
    expect(n.attitudeStage).toBe('friend');
    expect(n.unlockedCaps.cap_friend_60).toBe(false);
    expect(n.unlockedCaps.cap_like_95).toBe(false);
  });

  it('解锁范围隔离：任何单一事件只解锁自己对应的上限位，绝不顺延解锁 cap_like_95', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.npcs.noah.attitude = 60;
      s.npcs.noah.affection = 60;
      s.npcs.noah.unlockedCaps = { cap_friend_60: false, cap_like_95: false };
    });
    engine.effects.dispatch([{ type: 'unlockNpcCap', npcId: 'noah', capId: 'cap_friend_60' }]);
    expect(engine.store.getState().npcs.noah.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(engine.store.getState().npcs.noah.attitudeStage).toBe('above_friend');
  });

  it('态度值小数、上限锁与计数随存档往返保留；旧档缺少 attitude 时由 affection 迁移', () => {
    const { engine, storage } = makeEngine();
    engine.store.mutate((s) => {
      const n = s.npcs.noah;
      n.unlockedCaps = { cap_friend_60: true, cap_like_95: false };
      n.attitude = 72.35;
      n.affection = 72;
      n.attitudeStage = 'like';
      n.relationship = 'like';
    });
    engine.incrementAttitudeCounter('noah', 'noahDeepTalkCount', 2);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    engine.store.mutate((s) => {
      s.npcs.noah.attitude = 0;
      s.npcs.noah.unlockedCaps = { cap_friend_60: false, cap_like_95: false };
      s.noahDeepTalkCount = 0;
    });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    const n = engine.store.getState().npcs.noah;
    expect(n.attitude).toBeCloseTo(72.35, 4);
    expect(n.affection).toBe(72);
    expect(n.attitudeStage).toBe('like');
    expect(n.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(engine.store.getState().noahDeepTalkCount).toBe(2);

    // 旧格式存档：去掉 attitude / attitudeStage / unlockedCaps 字段，仅保留旧 affection / relationship
    const env = JSON.parse(storage.getItem('save:manual_1')!);
    delete env.state.npcs.noah.attitude;
    delete env.state.npcs.noah.attitudeStage;
    delete env.state.npcs.noah.unlockedCaps;
    env.state.npcs.noah.affection = 50;
    env.state.npcs.noah.relationship = 'friend';
    storage.setItem('save:manual_2', JSON.stringify(env));
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_2' });
    const migrated = engine.store.getState().npcs.noah;
    expect(migrated.attitude).toBe(50);
    expect(migrated.unlockedCaps).toEqual({ cap_friend_60: false, cap_like_95: false });
    expect(migrated.attitudeStage).toBe('friend');
  });

  it('导出便捷入口 modifyNpcAttitude 支持绑定后的 (npcId, rawDelta, options) 调用', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.npcs.noah.attitude = 60;
      s.npcs.noah.affection = 60;
      s.npcs.noah.unlockedCaps = { cap_friend_60: true, cap_like_95: false };
    });
    const res = standaloneModifyAttitude('noah', 10);
    expect(res?.after).toBeCloseTo(71.5, 4);
    expect(engine.store.getState().npcs.noah.attitude).toBeCloseTo(71.5, 4);
  });

  it('支持按 NPC 覆写阶段配置', () => {
    resetAttitudeConfigOverrides();
    const rt = makeRuntime(10);
    applyAttitudeDelta(rt, 10); // 默认 1.0 -> 20
    expect(rt.attitude).toBe(20);
    // 覆写 noah 的朋友阶段增益倍率为 2.0
    registerAttitudeConfigOverride('noah', { stages: { friend: { gainMultiplier: 2 } } });
    const rt2 = makeRuntime(10);
    applyAttitudeDelta(rt2, 10);
    expect(rt2.attitude).toBe(30);
    resetAttitudeConfigOverrides();
  });
});

describe('态度突破事件体系（诺亚 cap_friend_60）与入夜长谈', () => {
  it('女装礼盒隔日清晨剧情自动解锁 cap_friend_60（仅 60 锁）并留下阶段/上限解锁提示', () => {
    const { engine, reg } = makeEngine();
    engine.effects.dispatch([
      { type: 'setFlag', key: 'noah_gifted_dress_box', value: true },
      { type: 'setFlag', key: 'noah_dress_morning_done', value: true },
    ]);
    const s = engine.store.getState();
    expect(s.npcs.noah.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(s.log.some((l) => l.text === '[ 诺亚对你的态度产生了微妙的变化 ]')).toBe(true);
    expect(reg.t('attitude.cap_hint.cap_friend_60', { name: '诺亚' })).toBe('诺亚对你的态度产生了微妙的变化。');
    expect(reg.t('attitude.cap_hint.cap_like_95', { name: '诺亚' })).toBe('诺亚对你的态度：现在视你为重要之人。');
  });

  it('预留一次性事件 noah_visit_home_done 与计数钩子 noahCoopSurviveCount=2 均可解锁 cap_friend_60，且绝不顺延 95 锁', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'setFlag', key: 'noah_visit_home_done', value: true }]);
    expect(engine.store.getState().npcs.noah.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });

    const b = makeEngine();
    b.engine.incrementAttitudeCounter('noah', 'noahCoopSurviveCount', 1);
    expect(b.engine.store.getState().npcs.noah.unlockedCaps.cap_friend_60).toBe(false);
    b.engine.incrementAttitudeCounter('noah', 'noahCoopSurviveCount', 1);
    expect(b.engine.store.getState().npcs.noah.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(b.engine.store.getState().noahCoopSurviveCount).toBe(2);
    expect(b.engine.store.getState().player.flags.noahCoopSurviveCount).toBe(2);
  });

  it('入夜长谈与共餐：仅入夜+存活在场诺亚+持有高能罐头或草莓牛奶时出现；耗 60 分钟、消耗补给、每日 1 次、态度 +2', () => {
    const { engine, reg } = makeEngine();
    expect(engine.choiceViews().some((v) => v.choice.id === 'hub_deep_talk')).toBe(false);
    expect(reg.t('attitude.deep_talk.choice')).toBe('入夜后的长谈与共餐');

    // 白天不出现
    engine.effects.dispatch([{ type: 'setTime', minutes: 10 * 60 }]);
    engine.store.mutate((s) => { s.inventory.energy_can = 1; });
    expect(engine.choiceViews().some((v) => v.choice.id === 'hub_deep_talk')).toBe(false);

    // 入夜但无补给不出现
    engine.effects.dispatch([{ type: 'setTime', minutes: 1200 }]);
    engine.store.mutate((s) => { delete s.inventory.energy_can; });
    expect(engine.choiceViews().some((v) => v.choice.id === 'hub_deep_talk')).toBe(false);

    // 入夜 + 补给出现
    engine.store.mutate((s) => { s.inventory.milk = 1; s.inventory.energy_can = 1; });
    const ids = engine.choiceViews().map((v) => v.choice.id);
    expect(ids).toContain('hub_deep_talk');

    const timeBefore = engine.store.getState().time;
    const attBefore = engine.store.getState().npcs.noah.attitude;
    const logLen = engine.store.getState().log.length;
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_deep_talk' })).toBe(true);
    let s = engine.store.getState();
    expect(s.time).toBe(timeBefore + 60);
    // 两种补给都在时优先消耗高能罐头 ×1（草莓牛奶保留）
    expect(s.inventory.energy_can ?? 0).toBe(0);
    expect(s.inventory.milk).toBe(1);
    expect(s.npcs.noah.attitude).toBeCloseTo(attBefore + 2, 4);
    expect(s.noahDeepTalkCount).toBe(1);
    expect(s.player.flags.noahDeepTalkCount).toBe(1);
    expect(s.player.flags.noah_deep_talk_day).toBe(1);
    expect(s.log.slice(logLen).map((l) => l.text)).toEqual([
      reg.t('attitude.deep_talk.log_1'),
      reg.t('attitude.deep_talk.log_2'),
    ]);

    // 当日再次不可触发（限 1 次）
    expect(engine.choiceViews().some((v) => v.choice.id === 'hub_deep_talk')).toBe(false);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_deep_talk' })).toBe(false);

    // 次日入夜可用草莓牛奶
    engine.store.mutate((st) => { st.time = 1440 + 1200; });
    expect(engine.choiceViews().some((v) => v.choice.id === 'hub_deep_talk')).toBe(true);
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_deep_talk' })).toBe(true);
    s = engine.store.getState();
    expect(s.inventory.milk ?? 0).toBe(0);
    expect(s.noahDeepTalkCount).toBe(2);
  });

  it('累计 3 次长谈触发 cap_friend_60 突破并追加定稿日志；仅解锁 60 锁；降阶重锁后需再累计 2 次', () => {
    const { engine, reg } = makeEngine();
    const clickDeepTalk = (day: number) => {
      engine.store.mutate((s) => {
        s.time = (day - 1) * 1440 + 1200;
        s.inventory.energy_can = 1;
      });
      expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_deep_talk' })).toBe(true);
    };
    clickDeepTalk(1);
    expect(engine.store.getState().npcs.noah.unlockedCaps).toEqual({ cap_friend_60: false, cap_like_95: false });
    clickDeepTalk(2);
    expect(engine.store.getState().npcs.noah.unlockedCaps).toEqual({ cap_friend_60: false, cap_like_95: false });
    const logBefore = engine.store.getState().log.length;
    clickDeepTalk(3);
    const s = engine.store.getState();
    expect(s.noahDeepTalkCount).toBe(3);
    expect(s.npcs.noah.unlockedCaps).toEqual({ cap_friend_60: true, cap_like_95: false });
    expect(s.npcs.noah.attitudeStage).toBe('friend'); // 态度 21，仅解锁上限，不等同跳阶
    expect(s.log.some((l) => l.text === reg.t('attitude.deep_talk.unlock_1'))).toBe(true);
    expect(s.log.some((l) => l.text === reg.t('attitude.deep_talk.unlock_2'))).toBe(true);
    expect(s.log.some((l) => l.text === '[ 诺亚对你的态度产生了微妙的变化 ]')).toBe(true);
    expect(s.log.slice(logBefore).some((l) => l.key === 'attitude.deep_talk.unlock_1')).toBe(true);

    // 降阶跌破 60 → 重新锁定 cap_friend_60
    engine.store.mutate((st) => {
      st.npcs.noah.attitude = 70;
      st.npcs.noah.attitudeStage = 'like';
      st.npcs.noah.relationship = 'like';
      st.npcs.noah.affection = 70;
    });
    engine.modifyNpcAttitude('noah', -20, { canDemote: true });
    expect(engine.store.getState().npcs.noah.attitudeStage).toBe('friend');
    expect(engine.store.getState().npcs.noah.unlockedCaps.cap_friend_60).toBe(false);

    // 重锁后仅再累计 2 次即可再次解锁（而非立刻被旧计数解锁）
    clickDeepTalk(4);
    expect(engine.store.getState().npcs.noah.unlockedCaps.cap_friend_60).toBe(false);
    clickDeepTalk(5);
    expect(engine.store.getState().npcs.noah.unlockedCaps.cap_friend_60).toBe(true);
    expect(engine.store.getState().noahDeepTalkCount).toBe(5);
  });
});

describe('态度 UI 呈现（纯扁平 + 锁头）', () => {
  it('仅展示阶段标签与当前数值（不显示「对你的态度」前缀与上限）；未解锁时显示 ICONS.lock', () => {
    const reg = createContentRegistry('zh-CN');
    const locked = makeRuntime(60);
    const lockedHtml = renderNpcRowsHtml(reg, {
      npcs: { noah: locked },
      inventory: {},
      flags: {},
      player: { flags: {} },
    } as never);
    expect(lockedHtml).toContain('<span class="att-stage">朋友</span>');
    expect(lockedHtml).toContain('<span class="att-value">60</span>');
    expect(lockedHtml).not.toContain('对你的态度 ·');
    expect(lockedHtml).not.toContain('60 /');
    expect(lockedHtml).toContain('attitude-lock-btn');
    expect(lockedHtml).toContain('data-cap-id="cap_friend_60"');
    expect(lockedHtml).toContain('诺亚对你的态度产生了微妙的变化。');
    expect(lockedHtml).toContain('<svg');
    expect(lockedHtml).not.toContain('att-bar');
    expect(lockedHtml).not.toContain('progressbar');

    const unlocked = makeRuntime(60, { cap_friend_60: true, cap_like_95: false });
    const ui = getAttitudeDisplayInfo(unlocked);
    expect(ui.percent).toBeCloseTo((60 / 70) * 100, 2);
    const unlockedHtml = renderNpcRowsHtml(reg, {
      npcs: { noah: unlocked },
      inventory: {},
      flags: {},
      player: { flags: {} },
    } as never);
    expect(unlockedHtml).toContain('<span class="att-stage">朋友之上</span>');
    expect(unlockedHtml).toContain('<span class="att-value">60</span>');
    expect(unlockedHtml).not.toContain('对你的态度 ·');
    expect(unlockedHtml).not.toContain('60 /');
    expect(unlockedHtml).not.toContain('attitude-lock-btn');

    const like = makeRuntime(72.4, { cap_friend_60: true, cap_like_95: false });
    const likeHtml = renderAttitudeMeterHtml(reg, '诺亚', getAttitudeDisplayInfo(like));
    expect(likeHtml).toContain('<span class="att-stage">喜欢</span>');
    expect(likeHtml).toContain('<span class="att-value">72</span>');
    expect(likeHtml).not.toContain('72 /');
    expect(likeHtml).not.toContain('attitude-lock-btn');
    expect(likeHtml).not.toContain('72.4');

    const cappedLike = makeRuntime(95, { cap_friend_60: true, cap_like_95: false });
    const cappedHtml = renderAttitudeMeterHtml(reg, '诺亚', getAttitudeDisplayInfo(cappedLike));
    expect(cappedHtml).toContain('<span class="att-stage">喜欢</span>');
    expect(cappedHtml).toContain('<span class="att-value">95</span>');
    expect(cappedHtml).not.toContain('95 /');
    expect(cappedHtml).toContain('data-cap-id="cap_like_95"');
    expect(cappedHtml).toContain('诺亚对你的态度：现在视你为重要之人。');

    const adore = makeRuntime(95, { cap_friend_60: true, cap_like_95: true });
    const adoreHtml = renderAttitudeMeterHtml(reg, '诺亚', getAttitudeDisplayInfo(adore));
    expect(adoreHtml).toContain('<span class="att-stage">爱慕</span>');
    expect(adoreHtml).toContain('<span class="att-value">95</span>');
    expect(adoreHtml).not.toContain('95 /');
    expect(adoreHtml).not.toContain('attitude-lock-btn');
  });

  it('霍尔与薇拉没有好感度系统：不渲染态度条，也不接受态度效果修改', () => {
    const { engine, reg } = makeEngine();
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'horl', met: true },
      { type: 'setNpcMet', npcId: 'vera', met: true },
      { type: 'modifyNpcAffection', npcId: 'horl', delta: 10 },
      { type: 'modifyNpcAttitude', npcId: 'vera', delta: 10 },
    ]);
    const s = engine.store.getState();
    expect(reg.npcs.get('horl').noAttitude).toBe(true);
    expect(reg.npcs.get('vera').noAttitude).toBe(true);
    expect(s.npcs.horl.attitude).toBe(0);
    expect(s.npcs.vera.attitude).toBe(0);
    const html = renderNpcRowsHtml(reg, s);
    expect(html).toMatch(/data-npc-id="horl"/);
    expect(html).toMatch(/data-npc-id="vera"/);
    expect(html).not.toMatch(/data-npc-id="horl"[^>]*data-attitude-stage/);
    expect(html).not.toMatch(/data-npc-id="vera"[^>]*data-attitude-stage/);
  });

  it('UI 标签不出现“好感”或替玩家预设双向感情的措辞；阶段变动日志无百分比与内部小数', () => {
    const reg = createContentRegistry('zh-CN');
    const texts = [
      reg.t('attitude.label'),
      reg.t('attitude.title'),
      reg.t('attitude.line', { stage: '朋友' }),
      reg.t('attitude.cap_hint.cap_friend_60', { name: '诺亚' }),
      reg.t('attitude.cap_hint.cap_like_95', { name: '诺亚' }),
      reg.t('attitude.stage_change', { name: '诺亚' }),
      reg.t('attitude.deep_talk.choice'),
      reg.t('attitude.stages.stranger'),
      reg.t('attitude.stages.acquaintance'),
      reg.t('attitude.stages.friend'),
      reg.t('attitude.stages.above_friend'),
      reg.t('attitude.stages.like'),
      reg.t('attitude.stages.adore'),
    ];
    for (const t of texts) {
      expect(t).not.toContain('好感');
      expect(t).not.toMatch(/喜欢上了|双向奔赴|彼此好感/);
      expect(t).not.toMatch(/%|\d+\.\d+/);
    }
    expect(reg.t('attitude.stage_change', { name: '诺亚' })).toBe('[ 诺亚对你的态度产生了微妙的变化 ]');
  });
});
