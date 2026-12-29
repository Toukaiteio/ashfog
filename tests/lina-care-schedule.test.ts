import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { getNpcLocation, resolveNpcSchedule } from '../src/core/npc/schedule';
import { INDOOR_CARDS } from '../src/core/systems/cardsIndoor';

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

describe('NPC 优先级条件日程：救回艾琳后莉娜照顾艾琳时刻表', () => {
  it('未完成救援与艾琳苏醒后，莉娜保持常规大厅摆摊日程', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 11 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hall';
      s.time = dayTime(3, 10, 0);
      s.player.flags.lina_known = true;
    });

    expect(getNpcLocation(engine.store.getState(), reg, 'lina')).toBe('dorm_hall');
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'lina')?.ruleId).toBeNull();
    let ids = engine.choiceViews().map((v) => v.choice.id);
    expect(ids).toContain('lina_open_barter');
    expect(ids).toContain('lina_ask_campus');
    expect(ids).not.toContain('lina_away_caring');
    expect(ids).not.toContain('lina_passing_care');

    // 艾琳醒来（status = 'normal'）后，自动恢复大厅摆摊
    engine.store.mutate((s) => {
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'normal';
    });
    expect(getNpcLocation(engine.store.getState(), reg, 'lina')).toBe('dorm_hall');
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'lina')?.ruleId).toBeNull();
    ids = engine.choiceViews().map((v) => v.choice.id);
    expect(ids).toContain('lina_open_barter');
  });

  it('艾琳昏迷期间：莉娜主驻 304，短时经过走廊与大厅，且大厅停止摆摊并按时段切换交互', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 22 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hall';
      s.player.flags.lina_known = true;
      s.player.flags.lina_ailin_stage = 'completed';
      s.npcs.ailin.status = 'coma';
    });

    // 上午 10:00：主驻 304 照看艾琳，大厅仅显示空摊位提示
    engine.store.mutate((s) => { s.time = dayTime(3, 10, 0); });
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'lina')).toEqual({
      locationId: 'dorm_304',
      activity: '在 304 寝室照看昏迷的艾琳',
      ruleId: 'care_ailin_coma',
    });
    let ids = engine.choiceViews().map((v) => v.choice.id);
    expect(ids).toContain('lina_away_caring');
    expect(ids).not.toContain('lina_passing_care');
    expect(ids).not.toContain('lina_open_barter');
    expect(ids).not.toContain('lina_ask_campus');

    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_away_caring' })).toBe(true);
    expect(engine.store.getState().log.some((l) => l.key === 'npc.hall.lina.log_away_caring')).toBe(true);

    // 08:40 与 17:40：短暂经过走廊
    engine.store.mutate((s) => { s.time = dayTime(3, 8, 40); });
    expect(getNpcLocation(engine.store.getState(), reg, 'lina')).toBe('corridor_dorm');
    engine.store.mutate((s) => { s.time = dayTime(3, 17, 40); });
    expect(getNpcLocation(engine.store.getState(), reg, 'lina')).toBe('corridor_dorm');

    // 12:40：短暂经过大厅，出现一次性的「叫住莉娜」选项，但仍不摆摊
    engine.store.mutate((s) => { s.time = dayTime(3, 12, 40); });
    expect(getNpcLocation(engine.store.getState(), reg, 'lina')).toBe('dorm_hall');
    ids = engine.choiceViews().map((v) => v.choice.id);
    expect(ids).toContain('lina_passing_care');
    expect(ids).not.toContain('lina_away_caring');
    expect(ids).not.toContain('lina_open_barter');

    const attBefore = engine.store.getState().npcs.lina.attitude;
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_passing_care' })).toBe(true);
    expect(engine.store.getState().npcs.lina.attitude).toBeGreaterThan(attBefore);
    expect(engine.store.getState().log.some((l) => l.key === 'npc.hall.lina.log_passing_care_1')).toBe(true);

    // 当天再次在大厅遇上也不再重复出现
    engine.store.mutate((s) => { s.time = dayTime(3, 18, 10); });
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('lina_passing_care');
  });

  it('走廊偶遇卡 cd_lina_passing_care 已注册于 corridor_dorm 区域卡池', () => {
    const card = INDOOR_CARDS.find((c) => c.id === 'cd_lina_passing_care');
    expect(card).toBeDefined();
    expect(card?.regionIds).toContain('corridor_dorm');
    expect(card?.choices.length).toBe(2);
  });
});

describe('NPC 优先级条件日程：诺亚苏醒后日常时刻表', () => {
  it('昏迷阶段留在宿舍；苏醒且未入队时按时段去水房/自习室/大厅/走廊，并在大厅触发每日 1 次煮饭偶遇', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 33 });
    engine.store.mutate((s) => {
      s.phase = 'world';
      s.locationId = 'dorm_hub';
      s.time = dayTime(3, 10, 0);
      s.npcs.noah.status = 'coma';
      s.npcs.noah.isCompanion = false;
    });

    // 昏迷时兜底留在宿舍
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'noah')?.ruleId).toBeNull();
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hub');

    // 苏醒且未入队：上午 10:00 在自习室，宿舍房间暂不显示赠礼
    engine.store.mutate((s) => {
      s.player.flags.noah_awake = true;
      s.npcs.noah.status = 'normal';
    });
    expect(resolveNpcSchedule(engine.store.getState(), reg, 'noah')).toEqual({
      locationId: 'study_room',
      activity: '在自习室翻看笔记和旧书',
      ruleId: 'awake_daily',
    });
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('hub_give_gift');

    // 11:45 在大厅研究菜谱/煮饭；进入大厅触发偶遇且每日 1 次
    engine.store.mutate((s) => {
      s.time = dayTime(3, 11, 45);
      s.locationId = 'dorm_hall';
    });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hall');
    expect(engine.choiceViews().map((v) => v.choice.id)).toContain('hall_meet_noah_cooking');

    const attBefore = engine.store.getState().npcs.noah.attitude;
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_meet_noah_cooking' })).toBe(true);
    expect(engine.store.getState().npcs.noah.attitude).toBeGreaterThan(attBefore);
    expect(engine.store.getState().log.some((l) => l.key === 'npc.noah.log_hall_cooking_low_1')).toBe(true);

    // 傍晚在大厅不再重复弹出
    engine.store.mutate((s) => { s.time = dayTime(3, 17, 45); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hall');
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('hall_meet_noah_cooking');

    // 08:45 水房、15:40 走廊、19:30 回宿舍
    engine.store.mutate((s) => { s.time = dayTime(3, 8, 45); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('water_room');
    engine.store.mutate((s) => { s.time = dayTime(3, 15, 40); });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('corridor_dorm');
    engine.store.mutate((s) => {
      s.time = dayTime(3, 19, 30);
      s.locationId = 'dorm_hub';
    });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hub');
    expect(engine.choiceViews().map((v) => v.choice.id)).toContain('hub_give_gift');

    // 若同行入队，则优先跟随玩家
    engine.store.mutate((s) => {
      s.time = dayTime(3, 10, 0);
      s.locationId = 'dorm_hub';
      s.npcs.noah.isCompanion = true;
    });
    expect(getNpcLocation(engine.store.getState(), reg, 'noah')).toBe('dorm_hub');
    expect(engine.choiceViews().map((v) => v.choice.id)).toContain('hub_give_gift');
  });

  it('诺亚在宿舍房间与大厅见面时，按 5 档态度阶段切换对应反应', () => {
    const tiers: Array<{ attitude: number; greetKey: string; cookKey: string }> = [
      { attitude: 15, greetKey: 'dorm.dorm_hub.greet_low', cookKey: 'npc.noah.log_hall_cooking_low_1' },
      { attitude: 50, greetKey: 'dorm.dorm_hub.greet_friend', cookKey: 'npc.noah.log_hall_cooking_1' },
      { attitude: 65, greetKey: 'dorm.dorm_hub.greet_above', cookKey: 'npc.noah.log_hall_cooking_above_1' },
      { attitude: 80, greetKey: 'dorm.dorm_hub.greet_like', cookKey: 'npc.noah.log_hall_cooking_like_1' },
      { attitude: 96, greetKey: 'dorm.dorm_hub.greet_adore', cookKey: 'npc.noah.log_hall_cooking_adore_1' },
    ];

    for (const t of tiers) {
      const { engine } = makeEngine();
      engine.dispatch({ type: 'NEW_GAME', seed: 44 });
      engine.store.mutate((s) => {
        s.phase = 'world';
        s.locationId = 'dorm_hall';
        s.time = dayTime(3, 19, 30);
        s.player.flags.noah_awake = true;
        s.npcs.noah.status = 'normal';
        s.npcs.noah.isCompanion = false;
        s.npcs.noah.attitude = t.attitude;
        s.npcs.noah.affection = t.attitude;
        if (t.attitude > 60) s.npcs.noah.unlockedCaps.cap_friend_60 = true;
        if (t.attitude >= 95) s.npcs.noah.unlockedCaps.cap_like_95 = true;
      });
      // 回到宿舍触发对应态度问候
      expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_back_to_room' }), t.greetKey).toBe(true);
      expect(engine.store.getState().log.some((l) => l.key === t.greetKey), t.greetKey).toBe(true);

      // 午间在大厅偶遇煮饭触发对应态度对话
      engine.store.mutate((s) => {
        s.time = dayTime(4, 11, 45);
        s.locationId = 'dorm_hall';
      });
      expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_meet_noah_cooking' }), t.cookKey).toBe(true);
      expect(engine.store.getState().log.some((l) => l.key === t.cookKey), t.cookKey).toBe(true);
    }
  });
});
