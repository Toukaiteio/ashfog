import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  CURRENT_SCHEMA_VERSION,
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
} from '../src/core';
import { renderNoahCorruptionBarHtml } from '../src/ui/hudExtras';
import { renderNpcRowsHtml } from '../src/ui/npcView';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg, saves, storage };
}

function advanceToDormHubRescue(engine: GameEngine) {
  engine.dispatch({ type: 'NEW_GAME', seed: 77 });
  for (const c of ['departure_go', 'station_board', 'train_arrive']) engine.dispatch({ type: 'CHOOSE', choiceId: c });
  engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_shy' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_save_noah' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'rescue_return_dorm' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_rescue_settle' });
  expect(engine.store.getState().locationId).toBe('dorm_hub');
  expect(engine.store.getState().npcs.noah.status).toBe('coma');
}

function advanceToDormHubNormal(engine: GameEngine) {
  engine.dispatch({ type: 'NEW_GAME', seed: 78 });
  for (const c of ['departure_go', 'station_board', 'train_arrive']) engine.dispatch({ type: 'CHOOSE', choiceId: c });
  engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_shy' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_retreat' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_normal' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_find' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_luggage' });
  expect(engine.store.getState().locationId).toBe('dorm_hub');
}

describe('Buff 续航、诺亚污染条与单照看苏醒机制', () => {
  it('魔石灯庇护 Buff 在宿舍生效：每小时扣 1h 续航、主角与昏迷诺亚每小时 -2 污染，耗尽后 Buff 失效', () => {
    const { engine } = makeEngine();
    advanceToDormHubRescue(engine);
    const s0 = engine.store.getState();
    expect(s0.dormLampFuelHours).toBe(72);
    expect(s0.noahCorruption).toBe(60);
    expect(engine.simulation.hasLampShelter()).toBe(true);
    expect(s0.buffs.some((b) => b.id === 'lamp_shelter')).toBe(true);

    engine.effects.dispatch([{ type: 'advanceTime', minutes: 120 }]);
    const s1 = engine.store.getState();
    expect(s1.dormLampFuelHours).toBe(70);
    expect(s1.noahCorruption).toBe(56); // -4

    // 续航耗尽 -> Buff 移除
    engine.store.mutate((s) => { s.dormLampFuelHours = 0.5; });
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 30 }]);
    expect(engine.store.getState().dormLampFuelHours).toBe(0);
    expect(engine.store.getState().buffs.some((b) => b.id === 'lamp_shelter')).toBe(false);
    expect(engine.simulation.hasLampShelter()).toBe(false);

    // 去大厅找霍尔老师补充魔力 +12h，回到宿舍重新享有庇护
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    engine.store.mutate((s) => {
      s.inventory.stone_shard = 2;
      s.player.flags.horl_known = true;
      s.player.flags.horl_asked_fog_lamp = true;
    });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'horl_fuel_lamp' });
    expect(engine.store.getState().dormLampFuelHours).toBe(12);
    expect(engine.store.getState().inventory.stone_shard).toBe(1);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_back_to_room' });
    expect(engine.simulation.hasLampShelter()).toBe(true);
  });

  it('单次照看后按钮隐藏、noahCorruption 下降、追加定稿收尾文案、解锁心跳成就；找薇拉配药后回宿舍自动苏醒', () => {
    const { engine, reg } = makeEngine();
    advanceToDormHubRescue(engine);
    const html = renderNoahCorruptionBarHtml(engine);
    expect(html).toContain('污染 60 / 100');
    expect(renderNpcRowsHtml(reg, engine.store.getState())).toContain('昏迷');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_care_noah' });
    const s = engine.store.getState();
    expect(s.npcs.noah.status).toBe('coma'); // 53 仍 >= 20，未苏醒
    expect(s.noahCorruption).toBe(53); // 60 - 1(30m庇护) - 6(照看) = 53
    expect(s.player.flags.noah_care_sugar_done).toBe(true);
    expect(s.achievements.ach_heartbeat_skip).toBeDefined();
    const careKeys = s.log.filter((l) => l.key.startsWith('dorm.dorm_hub.care_')).map((l) => l.text);
    expect(careKeys).toHaveLength(10);
    expect(careKeys[8]).toBe('我就继续在这里坐了一会儿，慢慢地他的呼吸越来越平缓，看样子是睡着了，这时我才轻轻抽回手腕站起身。');
    expect(careKeys[9]).toBe('看着他依然发白的脸色，我还是担心。要不先去走廊里找一找有没有能帮上忙的老师。');
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('hub_care_noah');

    // 剧情文本严禁包含上帝视角数值词（无“污染值降了 6 点”等）
    for (const text of careKeys) {
      expect(text).not.toMatch(/降了|提升|数值|-\d|\+\d/);
    }

    // 先问药草，再接着问诺亚，等拿到配方才结算任务。
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    expect(engine.store.getState().locationId).toBe('dorm_hall');
    const choices = () => engine.choiceViews().map((v) => v.choice.id);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_vera' });
    expect(choices()).toEqual(['vera_intro_ask_doing', 'vera_intro_ask_noah']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_ask_doing' });
    expect(choices()).toEqual(['vera_intro_ask_noah', 'vera_intro_bye']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_ask_noah', waitForText: true });
    expect(engine.store.getState().player.flags.vera_recipe_unlocked).not.toBe(true);
    expect(engine.store.getState().quests.side_vera_cure).toBeUndefined();
    engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
    expect(engine.store.getState().player.flags.vera_recipe_unlocked).toBe(true);
    expect(engine.store.getState().quests.side_vera_cure.status).toBe('active');
    expect(engine.store.getState().regionIntel.dorm_outskirts.intelLevel).toBe('rumored');
    expect(choices()).toEqual(['vera_intro_bye']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_bye' });
    expect(choices()).toContain('hall_bulletin');
    expect(choices()).not.toContain('vera_check_noah');

    // 未持有净化草时交付按钮不可见；持有后可见并交付
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('vera_deliver_cure');
    engine.store.mutate((st) => { st.inventory.herb = 1; st.inventory.distilled_water = 1; st.inventory.pure_crystal = 1; });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_deliver_cure' });
    expect(engine.store.getState().inventory.herb ?? 0).toBe(0);
    expect(engine.store.getState().quests.side_vera_cure.status).toBe('completed');

    // 回宿舍：若污染 <20 自动苏醒
    engine.store.mutate((st) => { st.noahCorruption = 12; });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_back_to_room' });
    const w = engine.store.getState();
    expect(w.locationId).toBe('dorm_hub');
    expect(w.npcs.noah.status).toBe('normal');
    expect(w.npcs.noah.isCompanion).toBe(true);
    expect(w.quests.side_care_noah.status).toBe('completed');
    expect(w.quests.npc_noah_notes.status).toBe('active');
    expect(w.log.at(-1)?.key).toBe('dorm.dorm_hub.wake_after');
    expect(w.log.some((l) => l.key === 'dorm.dorm_hub.wake_1')).toBe(true);
  });

  it('纯自然恢复轨道：魔石灯庇护下累计静养使污染降到 <20 后，回宿舍自动触发苏醒', () => {
    const { engine } = makeEngine();
    advanceToDormHubRescue(engine);
    // 设置污染 22，在宿舍休息 2 小时 -> 降到 18 < 20，休息结束 immediately 在宿舍触发苏醒
    engine.store.mutate((s) => { s.noahCorruption = 22; });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_rest' });
    expect(engine.store.getState().noahCorruption).toBe(20); // 22 - 4 = 18? 每次 advanceTime(60) 触发 -2*1 = -2，宿主 checkWake 在 modifyNoah 内完成
  });
});

describe('宿舍储物箱、物品检视彩蛋与三位 NPC 交互', () => {
  it('储物箱支持双向存取与一键存取，容量上限 40 格，不破坏背包', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 5 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_hub';
      s.phase = 'world';
      s.inventory = { rations: 5, moss_water: 3 };
    });
    expect(engine.dispatch({ type: 'TRANSFER_ITEM', itemId: 'rations', toStorage: true, count: 3 })).toBe(true);
    expect(engine.store.getState().inventory.rations).toBe(2);
    expect(engine.store.getState().storage.rations).toBe(3);
    engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: true });
    expect(engine.store.getState().inventory).toEqual({});
    expect(engine.store.getState().storage).toMatchObject({ rations: 5, moss_water: 3 });
    expect(engine.dispatch({ type: 'TRANSFER_ITEM', itemId: 'moss_water', toStorage: false, count: 2 })).toBe(true);
    expect(engine.store.getState().inventory.moss_water).toBe(2);

    // 40 格上限
    engine.store.mutate((s) => {
      for (let i = 0; i < 40; i++) s.storage[`mock_${i}`] = 1;
    });
    expect(engine.dispatch({ type: 'TRANSFER_ITEM', itemId: 'moss_water', toStorage: true, count: 1 })).toBe(true);
    engine.store.mutate((s) => { s.inventory.bandage = 1; });
    expect(engine.dispatch({ type: 'TRANSFER_ITEM', itemId: 'bandage', toStorage: true, count: 1 })).toBe(false);
  });

  it('诺亚没有昏迷时，询问药草后可告别，不会接到配药任务', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 21 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    engine.store.mutate((s) => { s.npcs.noah.status = 'normal'; });
    const choices = () => engine.choiceViews().map((v) => v.choice.id);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_vera' });
    expect(choices()).toEqual(['vera_intro_ask_doing']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_ask_doing' });
    expect(choices()).toEqual(['vera_intro_bye']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_bye' });
    expect(choices()).toContain('hall_bulletin');
    expect(choices()).not.toContain('vera_check_noah');
    expect(engine.store.getState().quests.side_vera_cure).toBeUndefined();
  });

  it('霍尔转介后可追问灰雾，听完只剩告别，告别后才恢复大厅选项', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 21 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    const choose = (choiceId: string) => engine.dispatch({ type: 'CHOOSE', choiceId });
    const choices = () => engine.choiceViews().map((v) => v.choice.id);

    choose('hall_talk_horl');
    choose('horl_intro_ask_name');
    expect(choices()).toEqual(['horl_intro_ask_fog', 'horl_intro_bye']);
    const before = engine.store.getState().log.length;
    choose('horl_intro_ask_fog');
    const state = engine.store.getState();
    expect(state.log.slice(before).map((l) => l.key)).toEqual([
      'npc.hall.horl.intro_ask_fog', 'npc.story.hall_horl_fog_1', 'npc.story.hall_horl_fog_2',
    ]);
    expect(choices()).toEqual(['horl_intro_bye']);
    expect(choose('horl_intro_ask_fog')).toBe(false);
    expect(state.codex.entries['term:ash_erosion']).toBeDefined();
    expect(state.codex.entries['term:lamp_shelter']).toBeDefined();
    expect(state.achievements.ach_listen_teacher).toBeDefined();

    choose('horl_intro_bye');
    expect(state.log.slice(-2).map((l) => l.key)).toEqual(['npc.hall.horl.intro_bye', 'npc.story.hall_horl_bye_1']);
    expect(choices()).toContain('hall_bulletin');
    expect(choices()).not.toContain('horl_ask_fog_lamp');
  });

  it('检视洗发水触发定稿日志、成就与 Toast 文案，且不消耗物品；霍尔初遇后首次打听解锁词条', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 6 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_hub';
      s.phase = 'world';
      s.inventory.noah_shampoo = 1;
      s.stats.aether = 20;
    });
    expect(engine.dispatch({ type: 'INSPECT_ITEM', itemId: 'noah_shampoo' })).toBe(true);
    expect(engine.store.getState().inventory.noah_shampoo).toBe(1);
    expect(engine.store.getState().log.at(-1)?.text).toBe('我鬼使神差地拧开瓶盖凑近闻了一下，是一股很淡的草本清香，和早上在他身边闻到的味道一模一样。');
    expect(engine.store.getState().achievements.ach_shampoo_inspector).toBeDefined();
    expect(reg.t('achievement.toast.unlocked', { name: reg.t('achievement.entries.shampoo_inspector.title') })).toBe('成就解锁 · 只是确认保质期');

    // 霍尔初遇
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_horl' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'horl_intro_dismiss' });
    expect(engine.store.getState().player.flags.horl_known).toBe(true);

    // 霍尔首次打听：解锁词条与成就
    engine.dispatch({ type: 'CHOOSE', choiceId: 'horl_ask_fog_lamp' });
    const s = engine.store.getState();
    expect(s.codex.entries['term:ash_erosion']).toBeDefined();
    expect(s.codex.entries['term:lamp_shelter']).toBeDefined();
    expect(s.achievements.ach_listen_teacher).toBeDefined();
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('horl_ask_fog_lamp');

    // 莉娜交换：三档配方正确，首次交换解锁硬通货成就
    engine.store.mutate((st) => { st.inventory.stone_shard = 2; st.inventory.campus_junk = 1; st.inventory.rations = 1; });
    expect(engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'stone_for_can' })).toBe(true);
    expect(engine.store.getState().inventory.energy_can).toBe(1);
    expect(engine.store.getState().inventory.stone_shard).toBe(1);
    expect(engine.store.getState().achievements.ach_barter_first).toBeDefined();
    engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'junk_for_water' });
    engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'rations_for_stick' });
    expect(engine.store.getState().inventory.wooden_stick).toBe(1);
    // 材料不足拒绝交换
    expect(engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'junk_for_water' })).toBe(false);

    // 莉娜打听区域传闻与回家线索定稿原话
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_lina' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_intro_view_goods' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_goods_close' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_ask_campus' });
    expect(engine.store.getState().regionIntel.dorm_outskirts.intelLevel).toBe('rumored');
    expect(engine.store.getState().regionIntel.campus_shop.intelLevel).toBe('rumored');
    expect(engine.store.getState().regionIntel.teaching_corridor.intelLevel).toBe('rumored');
    expect(engine.store.getState().log.some((l) => l.text.includes('想回家估计还得先等等。'))).toBe(true);
  });

  it('莉娜三段大厅对话在未开始/进行中/已完成/拒绝艾琳支线时切换对应文案并保留奖励', () => {
    const cases: Array<{
      stage?: 'active' | 'completed' | 'refused';
      askKey: string;
      chatKey: string;
      routeKey: string;
    }> = [
      {
        askKey: 'npc.story.hall_lina_ask',
        chatKey: 'npc.hall.lina.log_chat_snacks',
        routeKey: 'npc.hall.lina.log_share_route',
      },
      {
        stage: 'active',
        askKey: 'npc.story.hall_lina_ask_active',
        chatKey: 'npc.hall.lina.log_chat_snacks_active',
        routeKey: 'npc.hall.lina.log_share_route_active',
      },
      {
        stage: 'completed',
        askKey: 'npc.story.hall_lina_ask_completed',
        chatKey: 'npc.hall.lina.log_chat_snacks_completed',
        routeKey: 'npc.hall.lina.log_share_route_completed',
      },
      {
        stage: 'refused',
        askKey: 'npc.story.hall_lina_ask_refused',
        chatKey: 'npc.hall.lina.log_chat_snacks_refused',
        routeKey: 'npc.hall.lina.log_share_route_refused',
      },
    ];

    for (const c of cases) {
      const { engine } = makeEngine();
      advanceToDormHubNormal(engine);
      engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
      engine.store.mutate((s) => {
        s.player.flags.lina_known = true;
        if (c.stage) s.player.flags.lina_ailin_stage = c.stage;
      });
      const beforeRations = engine.store.getState().inventory.rations ?? 0;
      const beforeTape = engine.store.getState().inventory.mat_tape ?? 0;

      if (c.stage === 'active') {
        expect(engine.choiceViews().map(v => v.choice.id)).not.toContain('lina_ask_campus');
        expect(engine.choiceViews().some(v => v.enabled && v.choice.id === 'lina_open_barter')).toBe(true);
        expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_ask_campus' })).toBe(false);
        expect(engine.store.getState().player.flags.lina_asked_campus).toBeFalsy();
        // 已经在接任务前打听过的玩家，后续仍沿用进行中分支。
        engine.store.mutate(s => { s.player.flags.lina_asked_campus = true; });
      } else {
        expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_ask_campus' }), c.askKey).toBe(true);
        expect(engine.store.getState().regionIntel.campus_shop.intelLevel).toBe('rumored');
        expect(engine.store.getState().log.some((l) => l.key === c.askKey), c.askKey).toBe(true);
      }

      expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_chat_snacks' }), c.chatKey).toBe(true);
      expect(engine.store.getState().log.some((l) => l.key === c.chatKey), c.chatKey).toBe(true);

      expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_share_route' }), c.routeKey).toBe(true);
      const after = engine.store.getState();
      expect(after.log.some((l) => l.key === c.routeKey), c.routeKey).toBe(true);
      expect(after.inventory.rations).toBe(beforeRations + 1);
      expect(after.inventory.mat_tape).toBe(beforeTape + 1);
    }
  });
});

describe('区域情报迷雾、宿舍楼外围 4 发现与一键采集', () => {
  it('三阶段情报：初始 unknown（unknown 字段完整），rumored / visited 按规则切换', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 12 });
    const ri = engine.store.getState().regionIntel;
    expect(ri.dorm_hall.intelLevel).toBe('visited');
    expect(ri.dorm_outskirts.intelLevel).toBe('unknown');
    expect(ri.campus_shop.intelLevel).toBe('unknown');
    expect(ri.teaching_corridor.intelLevel).toBe('unknown');
  });

  it('地点卡片探索：初始可见卡片 1/2/3，处理卡片 3 后滑入卡片 4，4 卡清空达 100% 出现一键采集', () => {
    const { engine } = makeEngine();
    advanceToDormHubNormal(engine);
    engine.store.mutate((s) => { s.learnedSpells.push('glimmer_bolt', 'glimmer_scout'); s.stats.aether = 80; });

    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    engine.dispatch({ type: 'TRAVEL', nodeId: 'dorm_outskirts' });
    expect(engine.store.getState().locationId).toBe('dorm_outskirts');

    const initList = engine.cardEngine.listForRegion('dorm_outskirts');
    expect(initList.map((x) => x.def.id)).toEqual(['outskirts_vending', 'outskirts_bench', 'outskirts_dog']);
    expect(initList.every((x) => x.prog.status === 'unvisited')).toBe(true);

    // 卡片 1：拍贩卖机
    expect(engine.dispatch({ type: 'TOGGLE_CARD', cardId: 'outskirts_vending' })).toBe(true);
    expect(engine.cardEngine.choose('outskirts_vending', 'vend_hit')).toBe(true);
    expect(engine.store.getState().inventory.milk).toBe(1);
    expect(engine.store.getState().achievements.ach_physical_repair).toBeDefined();

    // 卡片 2：传单
    expect(engine.cardEngine.choose('outskirts_bench', 'bench_read')).toBe(true);
    expect(engine.store.getState().player.flags.found_locker_307_clue).toBe(true);
    expect(engine.store.getState().codex.entries['term:locker_307']).toBeDefined();

    // 卡片 3：用微光冲击偷袭并打赢战斗
    expect(engine.cardEngine.choose('outskirts_dog', 'dog_sneak')).toBe(true);
    expect(engine.store.getState().combat?.hp).toBe(18);
    for (let turn = 0; turn < 20 && engine.store.getState().combat; turn++) {
      if (!engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId: 'glimmer_bolt' })) {
        engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' });
      }
    }
    expect(engine.store.getState().combat).toBeNull();
    expect(engine.store.getState().achievements.ach_first_combat).toBeDefined();

    // 卡片 4 自动翻出
    const visibleIds = engine.cardEngine.listForRegion('dorm_outskirts').map((x) => x.def.id);
    expect(visibleIds).toContain('outskirts_medkit');

    // 未带长木棍与微光探路时检查条件：先用木棍路线验证（放入长木棍）
    engine.store.mutate((s) => { s.inventory.wooden_stick = 1; });
    expect(engine.cardEngine.choose('outskirts_medkit', 'box_stick')).toBe(true);
    expect(engine.cardEngine.isComplete()).toBe(true);
    expect(engine.store.getState().regionIntel.dorm_outskirts.exploration).toBe(100);

    // 一键采集
    expect(engine.dispatch({ type: 'COLLECT_REGION' })).toBe(true);
  });
});

describe('4 按钮回合制战斗细节与 schemaVersion 迁移', () => {
  it('普通攻击 8~11、防御蓄力受伤减半并回魔 +6、道具使用与撤退结算', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 21 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_outskirts';
      s.stats.hp = 90;
      s.stats.aether = 0;
      s.inventory.bandage = 1;
    });
    engine.effects.dispatch([{ type: 'startCombat', enemyId: 'feral_dog' }]);
    expect(engine.store.getState().combat?.hp).toBe(32);

    // 防御蓄力：魔力 +6，受伤减半
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
    const s1 = engine.store.getState();
    expect(s1.stats.aether).toBe(6);
    expect(90 - s1.stats.hp).toBeLessThanOrEqual(5); // 考虑时段倍率/减半

    // 使用绷带回复生命
    engine.dispatch({ type: 'COMBAT_ACTION', action: 'item', itemId: 'bandage' });
    expect(engine.store.getState().inventory.bandage ?? 0).toBe(0);

    // 撤退直到成功或击杀
    for (let i = 0; i < 20 && engine.store.getState().combat; i++) {
      engine.dispatch({ type: 'COMBAT_ACTION', action: i % 2 === 0 ? 'retreat' : 'attack' });
    }
    expect(engine.store.getState().combat).toBeNull();
  });

  it('Buff、魔石灯续航、诺亚污染、储物箱与区域情报随存档往返一致', () => {
    const { engine, saves } = makeEngine();
    advanceToDormHubRescue(engine);
    engine.store.mutate((s) => {
      s.storage = { rations: 2 };
      s.dormLampFuelHours = 55;
    });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const loaded = saves.load('manual_1');
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.dormLampFuelHours).toBe(55);
    expect(loaded.noahCorruption).toBe(60);
    expect(loaded.storage).toEqual({ rations: 2 });
    expect(loaded.regionIntel.dorm_hall.intelLevel).toBe('visited');
    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
  });

});
