import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  GameEngine,
  SaveManager,
  MemoryStorageAdapter,
  CURRENT_SCHEMA_VERSION,
  deriveEffectBadges,
  evaluateCondition,
} from '../src/core';
import type { SaveEnvelope } from '../src/core';

function makeEngine(autoSave = false) {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(autoSave);
  engine.start();
  return { engine, reg, saves, storage };
}

function advanceToDormMeet(engine: GameEngine, seed = 1) {
  engine.dispatch({ type: 'NEW_GAME', seed });
  for (const choiceId of ['departure_go', 'station_board', 'train_arrive']) {
    engine.dispatch({ type: 'CHOOSE', choiceId });
  }
}

function advanceToDormChat(engine: GameEngine, name = '阿岚', seed = 1) {
  advanceToDormMeet(engine, seed);
  engine.dispatch({ type: 'SUBMIT_NAME', name });
}

function advanceToDay2Morning(engine: GameEngine, name = '阿岚', seed = 1) {
  advanceToDormChat(engine, name, seed);
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
}

function advanceToAwaken(engine: GameEngine, name = '阿岚', seed = 1) {
  advanceToDay2Morning(engine, name, seed);
  // 第二天早晨无前进选项，只能通过周边区域（地图）点击中央广场：绊倒 -> 集合区奶糖 -> 开学典礼灾变
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_cough' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
}

describe('序章沉浸流程（数据驱动端到端）', () => {
  it('六阶段渐进 HUD 解锁 → 行内命名 → 宿舍自由互动 → 地图移动 → 昏迷解锁全部模块进入 awaken_corridor', () => {
    const { engine, reg } = makeEngine();
    const events: string[] = [];
    const blackouts: number[] = [];
    const mapTravels: string[] = [];
    engine.bus.on('HUD_MODULES_UNLOCKED', ({ modules }) => events.push(`HUD:${modules.join(',')}`));
    engine.bus.on('MAP_NODE_TRAVEL', ({ eventId }) => { mapTravels.push(eventId); events.push(`MAP:${eventId}`); });
    engine.bus.on('CINEMATIC_BLACKOUT', ({ duration }) => blackouts.push(duration));
    engine.bus.on('FEEDBACK_SHAKE', () => events.push('SHAKE'));
    engine.bus.on('FEEDBACK_FLASH', ({ tone }) => events.push(`FLASH:${tone}`));

    engine.dispatch({ type: 'NEW_GAME', seed: 2026 });
    const start = engine.store.getState();
    expect(start.phase).toBe('prologue');
    expect(start.locationId).toBe('prologue_departure');
    expect(Object.values(start.unlockedHud).every((v) => v === false)).toBe(true);
    expect(start.inventory).toEqual({});
    expect(start.player).toEqual({ name: '旅人', gender: 'male', flags: {} });
    expect(start.npcs.noah.met).toBe(false);

    // 阶段 2：车站 -> objective
    engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' });
    const st = engine.store.getState();
    expect(st.unlockedHud.objective).toBe(true);
    expect(st.unlockedHud.time).toBe(false);
    expect(st.unlockedHud.vitals).toBe(false);

    // 阶段 3：列车 -> inventory, time + 车票 + 09:30
    engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    const tr = engine.store.getState();
    expect(tr.unlockedHud.inventory).toBe(true);
    expect(tr.unlockedHud.time).toBe(true);
    expect(tr.inventory.oran_ticket).toBe(1);
    expect(tr.time).toBe(570); // 第 1 天 09:30
    expect(reg.t(tr.objectiveKey!)).toBe('搭乘列车前往奥兰市');

    // 阶段 4：宿舍初遇 -> npc, survival，消耗车票、18:40、赶路消耗态、面包
    engine.dispatch({ type: 'CHOOSE', choiceId: 'train_arrive' });
    const dm = engine.store.getState();
    expect(dm.unlockedHud.npc).toBe(true);
    expect(dm.unlockedHud.survival).toBe(true);
    expect(dm.inventory.oran_ticket ?? 0).toBe(0);
    expect(dm.inventory.warm_bread).toBe(1);
    expect(dm.time).toBe(1120); // 18:40
    expect(dm.stats).toMatchObject({ hunger: 65, thirst: 60, nutrition: 85 });
    expect(dm.npcs.noah).toMatchObject({ met: true, affection: 15, status: 'normal' });
    expect(reg.t(dm.objectiveKey!)).toBe('在宿舍安顿下来');

    // 命名进入宿舍互动
    expect(engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' })).toBe(true);
    expect(engine.store.getState().locationId).toBe('prologue_dorm_chat');
    expect(engine.store.getState().player.name).toBe('阿岚');

    // 宿舍自由互动：吃面包 -> 数值恢复、背包清空、选项隐藏；聊天两项涨好感且不重复
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_eat_bread' });
    const afterBread = engine.store.getState();
    expect(afterBread.stats).toMatchObject({ hunger: 80, thirst: 70, nutrition: 90 });
    expect(afterBread.inventory.warm_bread ?? 0).toBe(0);
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('dorm_eat_bread');
    expect(afterBread.log.some((l) => l.text === '面包还带着刚出炉的余温与麦香，配着温水咽下去，把赶了一整天路的疲惫都消散了不少。')).toBe(true);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
    const afterChat = engine.store.getState();
    expect(afterChat.npcs.noah.affection).toBe(22); // 15 + 5 + 2
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['dorm_rest']);
    // 尝试重复触发（绕过 UI 直接 dispatch 也会被条件拦截）
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' })).toBe(false);
    expect(engine.store.getState().npcs.noah.affection).toBe(22);

    // 休息进入第二天早晨 -> map + 08:30，两人分开出发诺亚暂不同行，无常规前进按钮
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
    const morning = engine.store.getState();
    expect(morning.locationId).toBe('prologue_day2_morning');
    expect(morning.unlockedHud.map).toBe(true);
    expect(morning.time).toBe(1950); // 第 2 天 08:30 = 1440 + 510
    expect(morning.npcs.noah).toMatchObject({ isCompanion: false, status: 'normal' });
    expect(engine.choiceViews()).toEqual([]);
    expect(reg.t(morning.objectiveKey!)).toBe('前往中央广场参加开学典礼');
    expect(engine.currentNode().world!.exits[0]).toMatchObject({
      targetNodeId: 'prologue_plaza_incident',
      statusKey: 'world.exitStatus.open',
    });

    // 地图移动进入绊倒插曲
    expect(engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' })).toBe(true);
    expect(engine.store.getState().locationId).toBe('prologue_plaza_incident');
    expect(mapTravels).toEqual(['day2_walk_to_central_plaza']);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_cough' });
    expect(engine.store.getState().npcs.noah).toMatchObject({ isCompanion: true, affection: 25 });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
    expect(engine.store.getState().locationId).toBe('prologue_plaza_candy');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
    expect(engine.store.getState().stats.hunger).toBe(83);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
    expect(engine.store.getState().locationId).toBe('prologue_day2_disaster');

    // 昏迷 -> 解锁 vitals & environment，所有 8 个模块全部解锁
    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
    const after = engine.store.getState();
    expect(after.locationId).toBe('awaken_corridor');
    expect(after.phase).toBe('world');
    expect(Object.values(after.unlockedHud).every((v) => v === true)).toBe(true);
    expect(after.time).toBe(2300);
    expect(after.stats).toMatchObject({ hp: 85, corruption: 24, hunger: 68, thirst: 52, nutrition: 90 });
    expect(after.npcs.noah).toMatchObject({ isCompanion: false, status: 'missing' });
    expect(after.objectiveKey).toBe('world.obj.survive_in_fog');
    expect(blackouts).toEqual([600]);
    expect(events.filter((e) => e === 'HUD:vitals,environment')).toHaveLength(1);
    expect(events).toContain('SHAKE');
    expect(events).toContain('FLASH:danger');

    const world = engine.currentNode().world!;
    expect(world.exits.map((e) => [reg.t(e.labelKey), reg.t(e.statusKey!)])).toEqual([
      ['中央广场', '灰雾浓重'],
      ['学生宿舍区', '可通行'],
      ['学院南门', '封锁'],
    ]);
  });

  it('面包双路径一致：背包直接 USE_ITEM 食用后，宿舍吃面包选项自动隐藏', () => {
    const { engine } = makeEngine();
    advanceToDormChat(engine, '阿岚', 7);
    const beforeIds = engine.choiceViews().map((v) => v.choice.id);
    expect(beforeIds).toContain('dorm_eat_bread');

    const ok = engine.dispatch({ type: 'USE_ITEM', itemId: 'warm_bread' });
    expect(ok).toBe(true);
    const s = engine.store.getState();
    expect(s.stats).toMatchObject({ hunger: 80, thirst: 70, nutrition: 90 });
    expect(s.inventory.warm_bread ?? 0).toBe(0);
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('dorm_eat_bread');
    // 再次食用失败不扣属性
    expect(engine.dispatch({ type: 'USE_ITEM', itemId: 'warm_bread' })).toBe(false);
    expect(engine.store.getState().stats.hunger).toBe(80);
  });

  it('未解锁 map 模块时地图移动拦截：宿舍阶段 TRAVEL 无效', () => {
    const { engine } = makeEngine();
    advanceToDormChat(engine, '阿岚', 7);
    expect(engine.store.getState().unlockedHud.map).toBe(false);
    expect(engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_day2_disaster' })).toBe(false);
    expect(engine.store.getState().locationId).toBe('prologue_dorm_chat');
  });

  it('行内命名边界：空输入回退默认名、超长截断到 12 字符、非命名节点拒绝提交', () => {
    const a = makeEngine();
    a.engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    expect(a.engine.dispatch({ type: 'SUBMIT_NAME', name: '不该生效' })).toBe(false);

    advanceToDormMeet(a.engine, 2);
    a.engine.dispatch({ type: 'SUBMIT_NAME', name: '   ' });
    expect(a.engine.store.getState().player.name).toBe('旅人');
    expect(a.engine.store.getState().locationId).toBe('prologue_dorm_chat');

    const b = makeEngine();
    advanceToDormMeet(b.engine, 3);
    b.engine.dispatch({ type: 'SUBMIT_NAME', name: '一二三四五六七八九十十一十二十三' });
    expect(b.engine.store.getState().player.name).toBe('一二三四五六七八九十十一');
    expect(b.engine.store.getState().player.name).toHaveLength(12);
  });

  it('最后抉择：救诺亚只展示消耗代价，不泄露任何回报', () => {
    const { engine, reg } = makeEngine();
    advanceToAwaken(engine, '阿岚', 12);
    const views = engine.choiceViews();
    expect(views.map((v) => reg.t(v.choice.labelKey))).toEqual([
      '冲进灰雾覆盖的中央广场，去寻找诺亚',
      '先捡起诺亚掉落的小布包，在走廊里搜刮可用物资',
      '广场太危险了，趁灰雾还没封死退路，先撤回学生宿舍区',
    ]);

    const saveView = views.find((v) => v.choice.id === 'awaken_save_noah')!;
    const saveBadges = deriveEffectBadges(saveView.choice.effects, reg);
    expect(saveBadges.map((b) => b.text)).toEqual(['污染 +10', '饱食 -8', '水分 -8']);
    expect(saveBadges.map((b) => b.tone)).toEqual(['danger', 'warn', 'warn']);
    expect(JSON.stringify(saveBadges)).not.toMatch(/诺亚|好感|同行|奖励|回报/);

    const beforeNpc = JSON.stringify(engine.store.getState().npcs.noah);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_save_noah' });
    const after = engine.store.getState();
    expect(after.stats).toMatchObject({ corruption: 34, hunger: 45, thirst: 34 });
    expect(after.player.flags.chose_save_noah).toBe(true);
    expect(JSON.stringify(after.npcs.noah)).toBe(beforeNpc);
    expect(after.npcs.noah.isCompanion).toBe(false);
    expect(after.log.some((l) => l.key === 'ui.log.placeholder_save_noah')).toBe(true);
    expect(after.log.at(-1)?.text).toBe('搜救诺亚事件尚未接入，当前框架演示完成。');

    const bagView = views.find((v) => v.choice.id === 'awaken_take_bag')!;
    expect(deriveEffectBadges(bagView.choice.effects, reg).map((b) => b.text)).toEqual(['饱食 -3', '水分 -3']);
    const retreatView = views.find((v) => v.choice.id === 'awaken_retreat')!;
    expect(deriveEffectBadges(retreatView.choice.effects, reg).map((b) => b.text)).toEqual(['饱食 -5', '水分 -5']);
  });

  it('HUD 解锁后自动执行一次存档', async () => {
    const { engine, saves } = makeEngine(true);
    advanceToAwaken(engine, '阿岚', 5);
    await new Promise((resolve) => setTimeout(resolve, 320));
    expect(saves.exists('auto')).toBe(true);
    const saved = saves.load('auto');
    expect(Object.values(saved.unlockedHud).every((v) => v === true)).toBe(true);
    expect(saved.locationId).toBe('awaken_corridor');
    expect(saved.player.name).toBe('阿岚');
  });
});

describe('触发器与反馈联动', () => {
  it('污染 >=40 触发一次性的 CRITICAL 日志与震动反馈，回落后可再次触发', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 99 });
    const flashes: string[] = [];
    engine.bus.on('FEEDBACK_FLASH', (p) => flashes.push(p.tone));

    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 30 }]); // 12+30=42
    expect(engine.store.getState().flags.fog_threshold_warned).toBe(true);
    const critLogs = engine.store.getState().log.filter((l) => l.style === 'critical');
    expect(critLogs.length).toBe(1);
    expect(flashes).toContain('danger');

    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 5 }]);
    expect(engine.store.getState().log.filter((l) => l.style === 'critical').length).toBe(1);

    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: -30 }]);
    expect(engine.store.getState().flags.fog_threshold_warned).toBe(false);
  });

  it('裂纹提灯在开放世界推进时间时仍会渗漏魔力', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 7 });
    engine.effects.dispatch([
      { type: 'addTag', tagId: 'cracked_lamp' },
      { type: 'gotoNode', nodeId: 'world.sandbox_hub' },
    ]);
    const before = engine.store.getState().stats.aether;
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 10 }]);
    expect(engine.store.getState().stats.aether).toBe(before - 3);
  });
});

describe('存档读写、迁移与导入导出', () => {
  it('手动/自动槽位保存与读取恢复完全一致的状态', () => {
    const { engine } = makeEngine();
    advanceToAwaken(engine, '阿岚', 555);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const snapshot = JSON.stringify(engine.store.getState());

    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_save_noah' });
    expect(engine.store.getState().stats.corruption).not.toBe(JSON.parse(snapshot).stats.corruption);

    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    const loaded = JSON.parse(JSON.stringify(engine.store.getState()));
    const expected = JSON.parse(snapshot);
    expect(loaded.stats).toEqual(expected.stats);
    expect(loaded.tags).toEqual(expected.tags);
    expect(loaded.inventory).toEqual(expected.inventory);
    expect(loaded.locationId).toBe(expected.locationId);
    expect(loaded.rngState).toBe(expected.rngState);
    expect(loaded.player).toEqual(expected.player);
    expect(loaded.npcs).toEqual(expected.npcs);
    expect(loaded.unlockedHud).toEqual(engine.store.getState().unlockedHud);
  });

  it('player.name / player.gender / player.flags 随存档序列化并在读取后恢复', () => {
    const { engine } = makeEngine();
    advanceToDormMeet(engine, 321);
    expect(engine.store.getState().player).toEqual({ name: '旅人', gender: 'male', flags: {} });
    engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
    expect(engine.store.getState().player.flags.mentioned_train_lamp).toBe(true);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    engine.store.mutate((s) => {
      s.player.name = '临时名字';
      s.player.flags.mentioned_train_lamp = false;
    });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(engine.store.getState().player).toMatchObject({
      name: '阿岚',
      gender: 'male',
      flags: { mentioned_train_lamp: true },
    });
  });

  it('支持 schemaVersion 0 -> 1 -> 2 -> 3 迁移、JSON 与 Base64 导出导入', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const rawEnv = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    const legacy = JSON.parse(JSON.stringify(rawEnv));
    legacy.schemaVersion = 0;
    delete legacy.state.flags;
    delete legacy.state.triggeredOnce;
    delete legacy.state.visitedNodes;
    delete legacy.state.rngState;
    delete legacy.state.player;
    delete legacy.state.hudUnlocked;
    delete legacy.state.npcs;
    const legacyStats = legacy.state.stats as Record<string, number>;
    delete legacyStats.hunger;
    delete legacyStats.thirst;
    delete legacyStats.nutrition;
    storage.setItem('save:manual_1', JSON.stringify(legacy));

    const migrated = saves.load('manual_1');
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.flags).toEqual({});
    expect(typeof migrated.rngState).toBe('number');
    expect(migrated.player).toEqual({ name: '旅人', gender: 'male', flags: {} });
    // 0 号老档在阶段 3 默认未给 hudUnlocked，被 2->3 迁移补为 true，故全模块解锁
    expect(Object.values(migrated.unlockedHud).every((v) => v === true)).toBe(true);
    expect(migrated.stats).toMatchObject({ hunger: 85, thirst: 85, nutrition: 90 });
    expect(migrated.npcs).toEqual({});

    const jsonStr = saves.exportSlot('manual_1', 'json');
    const b64Str = saves.exportSlot('manual_1', 'base64');
    expect(jsonStr.startsWith('{')).toBe(true);
    expect(b64Str.startsWith('{')).toBe(false);
    saves.importToSlot(b64Str, 'manual_2', 'base64');
    expect(saves.exists('manual_2')).toBe(true);
    saves.importToSlot(jsonStr, 'manual_3', 'json');
    expect(saves.exists('manual_3')).toBe(true);
  });

  it('schemaVersion 1 -> 3 迁移保留已有主角名并补齐生存/NPC 默认值', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };

    const v1Missing = JSON.parse(JSON.stringify(env));
    v1Missing.schemaVersion = 1;
    delete v1Missing.state.player;
    delete v1Missing.state.hudUnlocked;
    delete v1Missing.state.npcs;
    const statsMissing = v1Missing.state.stats as Record<string, number>;
    delete statsMissing.hunger;
    delete statsMissing.thirst;
    delete statsMissing.nutrition;
    storage.setItem('save:manual_1', JSON.stringify(v1Missing));
    const migratedMissing = saves.load('manual_1');
    expect(migratedMissing.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedMissing.player).toEqual({ name: '旅人', gender: 'male', flags: {} });
    expect(migratedMissing.stats).toMatchObject({ hunger: 85, thirst: 85, nutrition: 90 });

    const v1Named = JSON.parse(JSON.stringify(env));
    v1Named.schemaVersion = 1;
    v1Named.state.player = { name: '阿岚' };
    delete v1Named.state.hudUnlocked;
    delete v1Named.state.npcs;
    storage.setItem('save:manual_2', JSON.stringify(v1Named));
    const migratedNamed = saves.load('manual_2');
    expect(migratedNamed.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedNamed.player.name).toBe('阿岚');
    expect(migratedNamed.player.gender).toBe('male');
  });

  it('schemaVersion 2 -> 3 迁移补齐生存指标与 HUD 状态，读档后自动水合 NPC 运行时', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };

    const v2 = JSON.parse(JSON.stringify(env));
    v2.schemaVersion = 2;
    v2.state.player = { name: '阿岚' };
    const v2Stats = v2.state.stats as Record<string, number>;
    delete v2Stats.hunger;
    delete v2Stats.thirst;
    delete v2Stats.nutrition;
    delete v2.state.hudUnlocked;
    delete v2.state.npcs;
    storage.setItem('save:manual_1', JSON.stringify(v2));

    const direct = saves.load('manual_1');
    expect(direct.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(direct.player).toEqual({ name: '阿岚', gender: 'male', flags: {} });
    expect(Object.values(direct.unlockedHud).every((v) => v === true)).toBe(true);
    expect(direct.stats).toMatchObject({ hunger: 85, thirst: 85, nutrition: 90 });
    expect(direct.npcs).toEqual({});

    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(engine.store.getState().player.name).toBe('阿岚');
    expect(engine.store.getState().npcs.noah).toMatchObject({
      id: 'noah',
      met: false,
      affection: 15,
      relationship: 'stranger',
      isCompanion: false,
      status: 'normal',
    });
  });

  it('旧版序章节点存档迁移到定稿序章起点并重新进入沉浸模式', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    const legacy = JSON.parse(JSON.stringify(env));
    legacy.schemaVersion = 2;
    legacy.state.locationId = 'prologue.02_beacon_breach';
    legacy.state.phase = 'prologue';
    legacy.state.player = { name: '阿岚' };
    delete legacy.state.hudUnlocked;
    delete legacy.state.npcs;
    storage.setItem('save:manual_1', JSON.stringify(legacy));

    const migrated = saves.load('manual_1');
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.locationId).toBe('prologue_departure');
    expect(migrated.phase).toBe('prologue');
    expect(Object.values(migrated.unlockedHud).every((v) => v === false)).toBe(true);

    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    expect(engine.store.getState().locationId).toBe('prologue_departure');
    expect(Object.values(engine.store.getState().unlockedHud).every((v) => v === false)).toBe(true);
  });

  it('存档损坏或引用未知节点时给出受控错误而非崩溃', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const env = JSON.parse(storage.getItem('save:manual_1')!);
    env.state.locationId = 'nonexistent.node';
    storage.setItem('save:manual_1', JSON.stringify(env));
    expect(() => saves.load('manual_1')).toThrow();
    expect(engine.store.getState().locationId).toBe('prologue_departure');
  });
});

describe('三栏世界面板、周边移动与物品使用', () => {
  it('正式开局节点声明世界情报；既有沙盒节点仍支持 TRAVEL 命令驱动移动', () => {
    const { engine, reg } = makeEngine();
    advanceToAwaken(engine, '阿岚', 12);
    const start = engine.currentNode();
    expect(start.id).toBe('awaken_corridor');
    expect(start.world).toBeDefined();
    expect(start.world!.env.length).toBeGreaterThan(0);
    expect(start.world!.objectives.length).toBeGreaterThan(0);
    expect(reg.t(start.world!.objectives[0])).toBe('在灰雾中活下去');

    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'world.sandbox_hub' }]);
    expect(engine.store.getState().phase).toBe('world');
    expect(engine.currentNode().world!.exits.some((e) => e.targetNodeId === 'world.fog_ruins')).toBe(true);

    const ok = engine.dispatch({ type: 'TRAVEL', nodeId: 'world.fog_ruins' }) as boolean;
    expect(ok).toBe(true);
    expect(engine.store.getState().locationId).toBe('world.fog_ruins');
    expect(engine.reg.t(engine.currentNode().world!.locationKey)).toBe('坍塌回廊');
  });

  it('背包物品 useEffects 通过 USE_ITEM 命令生效并扣除物品', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 12 });
    engine.effects.dispatch([{ type: 'addItem', itemId: 'saltbane', count: 1 }]);
    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 10 }]);
    const ok = engine.dispatch({ type: 'USE_ITEM', itemId: 'saltbane' }) as boolean;
    expect(ok).toBe(true);
    expect(engine.store.getState().inventory.saltbane ?? 0).toBe(0);
    expect(engine.store.getState().stats.corruption).toBe(10);
  });
});

describe('NPC 条件求值（通过注册表查询定义）', () => {
  it('npcAffection / npcRomanceable / npcStatus / isCompanion / hasFlag 可组合使用', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'modifyNpcAffection', npcId: 'noah', delta: 15 },
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
      { type: 'setFlag', key: 'chose_save_noah', value: true },
    ]);
    const state = engine.store.getState();
    expect(evaluateCondition({ npcAffection: 'noah', op: 'gte', value: 30 }, { state, reg })).toBe(true);
    expect(evaluateCondition({ npcRomanceable: 'noah' }, { state, reg })).toBe(true);
    expect(evaluateCondition({ npcStatus: 'noah', equals: 'normal' }, { state, reg })).toBe(true);
    expect(evaluateCondition({ isCompanion: 'noah' }, { state, reg })).toBe(true);
    expect(evaluateCondition({ hasFlag: 'chose_save_noah' }, { state, reg })).toBe(true);
    expect(evaluateCondition({ hasFlag: 'not_set' }, { state, reg })).toBe(false);

    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'missing' }]);
    expect(engine.store.getState().npcs.noah.isCompanion).toBe(false);
    expect(evaluateCondition({ npcStatus: 'noah', equals: 'missing' }, { state: engine.store.getState(), reg })).toBe(true);
  });
});

describe('schemaVersion 3 -> 4 模块级 HUD 解锁迁移', () => {
  it('旧版 hudUnlocked: true 存档迁移为全部 8 个模块已解锁并可正常加载', () => {
    const { engine, saves, storage } = makeEngine();
    advanceToAwaken(engine, '阿岚', 77);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    const v3 = JSON.parse(JSON.stringify(env));
    v3.schemaVersion = 3;
    const st = v3.state as Record<string, unknown>;
    delete st.unlockedHud;
    delete st.objectiveKey;
    st.hudUnlocked = true;
    storage.setItem('save:manual_1', JSON.stringify(v3));

    const migrated = saves.load('manual_1');
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(Object.values(migrated.unlockedHud).every((v) => v === true)).toBe(true);
    expect('hudUnlocked' in migrated).toBe(false);

    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
    expect(engine.store.getState().locationId).toBe('awaken_corridor');
    expect(engine.store.getState().unlockedHud.vitals).toBe(true);
  });

  it('旧版 hudUnlocked: false 且位于宿舍的存档迁移为对应阶段模块解锁，不会全黑或报错', () => {
    const { engine, saves, storage } = makeEngine();
    advanceToDormChat(engine, '阿岚', 78);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    const v3 = JSON.parse(JSON.stringify(env));
    v3.schemaVersion = 3;
    delete v3.state.unlockedHud;
    delete v3.state.objectiveKey;
    v3.state.hudUnlocked = false;
    storage.setItem('save:manual_1', JSON.stringify(v3));

    const migrated = saves.load('manual_1');
    expect(migrated.unlockedHud).toMatchObject({
      objective: true, inventory: true, time: true, npc: true, survival: true, map: false, vitals: false,
    });
    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
    expect(engine.store.getState().locationId).toBe('prologue_dorm_chat');
  });
});
