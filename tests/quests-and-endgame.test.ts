import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  CURRENT_SCHEMA_VERSION,
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
} from '../src/core';
import { richTextToPlain } from '../src/core/text/richTextParser';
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

/** 通过真实序章推进至 awaken_corridor（默认 normal 分支） */
function advanceToAwakenCorridor(engine: GameEngine, estranged = false) {
  engine.dispatch({ type: 'NEW_GAME', seed: 10 });
  for (const cid of ['departure_go', 'station_board', 'train_arrive', 'arrival_go_university', 'enrollment_go_dorm']) {
    engine.dispatch({ type: 'CHOOSE', choiceId: cid });
  }
  engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_shy' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
  engine.dispatch({ type: 'CHOOSE', choiceId: estranged ? 'candy_mouth' : 'candy_take' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
  engine.dispatch({ type: 'CHOOSE', choiceId: estranged ? 'disaster_blackout_estranged' : 'disaster_blackout' });
  expect(engine.store.getState().locationId).toBe('awaken_corridor');
}

describe('任务系统（主线 / 支线 / NPC 委托）', () => {
  it('四个任务文案逐字一致，类型与发布者配置正确（side_find_noah 带预留好感 +3 标记）', () => {
    const reg = createContentRegistry('zh-CN');
    const expected = [
      ['main_survive_campus', 'main', '在灰雾中活下去', '魔力塔的异变让整座校园被灰雾笼罩。先稳住状态，弄清楚外面的情况。', undefined],
      ['side_care_noah', 'side', '照看昏迷的诺亚', '诺亚在雾里待了太久，现在还在昏迷。留在宿舍照看他，帮他慢慢缓过来。', undefined],
      ['side_find_noah', 'side', '寻找失联的诺亚', '诺亚在灾变时失散在了中央广场附近。做好准备后，去广场那边找找看。', undefined],
      ['npc_noah_notes', 'npc', '找回掉在走廊的课堂笔记', '诺亚的课堂笔记掉在了教学楼走廊附近，等准备好后一起回去找找。', 'noah'],
    ] as const;
    for (const [id, type, title, desc, giver] of expected) {
      const q = reg.quests.get(id);
      expect(q.type).toBe(type);
      expect(reg.t(q.titleKey)).toBe(title);
      expect(reg.t(q.descriptionKey)).toBe(desc);
      expect(q.giverNpcId).toBe(giver);
    }
    expect(reg.quests.get('side_find_noah').reserve?.plannedRescueAffectionDelta).toBe(3);
  });

  it('acceptQuest / completeQuest / failQuest 状态流转正确、派发 QUEST_UPDATED 且幂等', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 3 });
    const events: Array<{ questId: string; action: string }> = [];
    engine.bus.on('QUEST_UPDATED', (e) => events.push(e));

    engine.effects.dispatch([
      { type: 'acceptQuest', questId: 'side_care_noah' },
      { type: 'acceptQuest', questId: 'side_care_noah' },
      { type: 'completeQuest', questId: 'side_care_noah' },
      { type: 'completeQuest', questId: 'side_care_noah' },
      { type: 'acceptQuest', questId: 'npc_noah_notes' },
      { type: 'failQuest', questId: 'npc_noah_notes' },
      { type: 'acceptQuest', questId: 'npc_noah_notes' },
    ]);
    expect(events).toEqual([
      { questId: 'side_care_noah', action: 'accepted' },
      { questId: 'side_care_noah', action: 'completed' },
      { questId: 'npc_noah_notes', action: 'accepted' },
      { questId: 'npc_noah_notes', action: 'failed' },
    ]);
    const q = engine.store.getState().quests;
    expect(q.side_care_noah.status).toBe('completed');
    expect(q.side_care_noah.completedAt).toBeDefined();
    expect(q.npc_noah_notes.status).toBe('failed');
  });

  it('任务进度随存档往返一致', () => {
    const { engine, saves } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.effects.dispatch([{ type: 'acceptQuest', questId: 'side_care_noah' }]);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const loaded = saves.load('manual_1');
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.quests.side_care_noah).toMatchObject({ status: 'active' });
    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
  });

});

describe('序章收尾三条分支与宿舍自由探索循环', () => {
  it('分支一（救诺亚）：不捡包、好感 +15、进入 coma、接取 side_care_noah、床边发糖后苏醒并完成支线与接取委托', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    const itemBefore = { ...engine.store.getState().inventory };

    // 选项 1 徽章只展示消耗（污染 +10、饱食 -8、水分 -8），不泄露好感或回报
    const view1 = engine.choiceViews().find((v) => v.choice.id === 'awaken_save_noah')!;
    expect(reg.t(view1.choice.labelKey)).toBe('冲进灰雾覆盖的中央广场，去寻找诺亚');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_save_noah' });
    let s = engine.store.getState();
    expect(s.locationId).toBe('awaken_rescue_noah');
    expect(s.inventory).toEqual(itemBefore); // 不获得任何物资
    expect(s.npcs.noah.status).toBe('coma');
    expect(s.npcs.noah.isCompanion).toBe(false);
    expect(s.player.flags.prologue_choice).toBe('rescue');

    const rescueTexts = s.log.slice(-12).map((l) => l.text);
    expect(rescueTexts).toHaveLength(12);
    expect(rescueTexts[0]).toBe('我咬了咬牙，顾不上地上的东西，直接冲进了破口外的雾里。');
    expect(rescueTexts[7]).toBe('他费力地睁开眼，看清是我后，嘴唇动了动，声音轻得几乎听不见：「……阿岚？你没事啊，太好了……」');
    expect(engine.choiceViews().map((v) => reg.t(v.choice.labelKey))).toEqual(['抱着诺亚赶回学生宿舍']);

    // 推进回宿舍落点 -> 昏迷状态面板显示「昏迷」
    engine.dispatch({ type: 'CHOOSE', choiceId: 'rescue_return_dorm' });
    expect(engine.store.getState().locationId).toBe('dorm_arrival_rescue');
    expect(renderNpcRowsHtml(reg, engine.store.getState())).toContain('昏迷');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_rescue_settle' });
    s = engine.store.getState();
    expect(s.locationId).toBe('dorm_hub');
    expect(s.player.flags.prologue_completed).toBe(true);
    expect(s.quests.main_survive_campus).toMatchObject({ status: 'active' });
    expect(s.quests.side_care_noah).toMatchObject({ status: 'active' });

    // dorm_hub 默认环境描述：诺亚昏迷中
    expect(s.log.slice(-1)[0].text).toBe('宿舍里的魔石灯安静地亮着，把外面的灰雾隔绝在楼外。靠窗的床上，诺亚还在沉睡。');
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual([
      'hub_care_noah',
      'hub_open_storage',
      'hub_go_hall',
      'hub_search_luggage',
      'hub_sleep_until_morning',
      'hub_rest',
    ]);

    // 行动 1：床边发糖 8 段日志，time +30，好感 +5，flag 置位
    const affBeforeCare = s.npcs.noah.affection;
    const timeBefore = s.time;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_care_noah' });
    s = engine.store.getState();
    expect(s.time).toBe(timeBefore + 30);
    expect(s.npcs.noah.affection).toBe(affBeforeCare + 5);
    expect(s.player.flags.noah_care_sugar_done).toBe(true);
    const careLogs = s.log.filter((l) => l.key.startsWith('dorm.dorm_hub.care_'));
    expect(careLogs).toHaveLength(10);
    expect(careLogs[0].beatStart).toBe(true);
    expect(careLogs[0].text).toBe('我打了盆温水，拧了条湿毛巾，小心翼翼地帮他擦掉脸颊和手背上的灰尘，又把被角掖好。');
    expect(careLogs[2].text).toBe('等等……我在心动什么啊！他可是男人啊！男人！');
    expect(careLogs[7].text).toBe('算了……就让他再抱一会儿吧。');
    expect(careLogs[9].text).toContain('要不先去走廊里找一找有没有能帮上忙的老师');
    expect(s.noahCorruption).toBe(53);
    expect(engine.choiceViews().map((v) => v.choice.id)).not.toContain('hub_care_noah');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_talk_vera' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_ask_noah' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_intro_bye' });
    engine.store.mutate((st) => { st.inventory.herb = 1; st.inventory.distilled_water = 1; st.inventory.pure_crystal = 1; });
    const questsEvents: Array<{ questId: string; action: string }> = [];
    engine.bus.on('QUEST_UPDATED', (e) => questsEvents.push(e));
    engine.dispatch({ type: 'CHOOSE', choiceId: 'vera_deliver_cure' });
    // 配药后仍需稍作恢复降至阈值以下（薇拉在大厅庇护下，或出门一小时学习/等待）
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 90 }]);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_back_to_room' });
    s = engine.store.getState();
    expect(s.npcs.noah.status).toBe('normal');
    expect(s.npcs.noah.isCompanion).toBe(true);
    expect(s.quests.side_care_noah.status).toBe('completed');
    expect(s.quests.npc_noah_notes).toMatchObject({ status: 'active' });
    expect(questsEvents).toContainEqual({ questId: 'side_care_noah', action: 'completed' });
    expect(questsEvents).toContainEqual({ questId: 'npc_noah_notes', action: 'accepted' });
    expect(s.log.at(-1)?.key).toBe('dorm.dorm_hub.wake_after');
    expect(s.log.at(-1)?.text).toBe('吃完饭后，诺亚主动把水杯和餐具洗干净收拾好了。');

    // 行动 3：整理个人物品（未决裂 -> 额外获得洗发水 + 指定日志，一次性）
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['hub_open_storage', 'hub_go_hall', 'hub_give_gift', 'hub_search_luggage', 'hub_sleep_until_morning', 'hub_rest']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_search_luggage' });
    s = engine.store.getState();
    expect(s.inventory.noah_shampoo).toBe(1);
    expect(s.log.at(-1)?.text).toBe('我把带过来的行李箱翻找了一遍，清点出一些能用上的干粮和清水。顺手收拾洗漱台时，还在架子边看到了一瓶诺亚昨天买回来的草本洗发水。');
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['hub_open_storage', 'hub_go_hall', 'hub_give_gift', 'hub_sleep_until_morning', 'hub_rest']);

    // 行动 4：休息（常驻，可重复）
    const hpBefore = s.stats.hp;
    const tBeforeRest = s.time;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_rest' });
    s = engine.store.getState();
    expect(s.time).toBe(tBeforeRest + 60);
    expect(s.stats.hp).toBe(Math.min(100, hpBefore + 10));
    expect(s.log.at(-1)?.text).toBe('我在床边躺下来闭目养神了一会儿，紧绷的神经稍微放松了些。');
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['hub_open_storage', 'hub_go_hall', 'hub_give_gift', 'hub_sleep_until_morning', 'hub_rest']);

    // 校园小卖部与教学楼走廊已开放为真实出口，不再是占位入口；直接触发占位提示仍不离开 dorm_hub
    expect(engine.placeholderExits()).toEqual([]);
    const hubExits = reg.nodes.get('dorm_hub').world?.exits ?? [];
    expect(hubExits.find((e) => e.labelKey === 'explore.map.campus_shop')?.targetNodeId).toBe('campus_shop');
    expect(hubExits.find((e) => e.labelKey === 'explore.map.teaching_corridor')?.targetNodeId).toBe('teaching_corridor');
    engine.dispatch({ type: 'PLACEHOLDER_EXIT', placeholderKey: 'dorm.common.area_placeholder' });
    expect(engine.store.getState().locationId).toBe('dorm_hub');
    expect(engine.store.getState().log.at(-1)?.text).toBe('[区域探索即将开放]');
  });

  it('分支二（捡包搜刮）：获得干粮×2 清水×2 魔法石×1，抵达失联落点后选择找回 -> 接取 side_find_noah', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    let s = engine.store.getState();
    expect(s.locationId).toBe('awaken_loot_corridor');
    // 诺亚的包直接获得并装备到 backpack 槽位，原包内物资自动装入 contents 子空间
    expect(s.equipment.backpack?.itemId).toBe('equip_noah_bag');
    expect(s.bagContents.rations).toBe(2);
    expect(s.bagContents.moss_water).toBe(2);
    expect(s.bagContents.ember_stone).toBe(1);
    expect(s.inventory.rations ?? 0).toBe(0);
    expect(s.player.flags.prologue_choice).toBe('loot');
    expect(s.log.filter((l) => l.key.startsWith('dorm.awaken_loot_corridor.p')).slice(-5)).toHaveLength(5);
    expect(engine.choiceViews().map((v) => reg.t(v.choice.labelKey))).toEqual(['撤回学生宿舍']);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'loot_retreat_normal' });
    expect(engine.store.getState().locationId).toBe('dorm_arrival_missing');
    const views = engine.choiceViews();
    expect(views.map((v) => reg.t(v.choice.labelKey))).toEqual([
      '等稍微整顿一下，还是得去广场找诺亚',
      '外面的雾太危险了，现在顾不上别人',
    ]);
    expect(views[1].choice.warningKey).toBe('ui.warning.major_story_impact');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_find' });
    expect(engine.store.getState().quests.side_find_noah).toMatchObject({ status: 'active' });
    expect(engine.store.getState().npcs.noah.permanentlyRemoved).toBeFalsy();
    expect(engine.choiceViews().map((v) => reg.t(v.choice.labelKey))).toEqual(['开始整理宿舍']);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_luggage' });
    expect(engine.store.getState().locationId).toBe('dorm_hub');
    expect(engine.store.getState().player.flags.prologue_completed).toBe(true);
    // 失联环境描述
    expect(engine.store.getState().log.at(-1)?.text).toBe('宿舍里的魔石灯安静地亮着，把外面的灰雾隔绝在楼外。屋里静悄悄的。');
  });

  it('分支三（直接撤回）：无物资收益；落点选「外面的雾太危险了，现在顾不上别人」后带警告并永久移除诺亚、主线失联环境', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    const invBefore = { ...engine.store.getState().inventory };
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_retreat' });
    expect(engine.store.getState().locationId).toBe('awaken_retreat_dorm');
    expect(engine.store.getState().inventory).toEqual(invBefore);
    expect(engine.store.getState().log.at(-1)?.text).toBe('走廊尽头的魔石灯又闪了一下，雾气似乎比刚才又逼近了些。我深吸了一口气，最后往广场方向看了一眼，转身沿着相对完好的侧廊，快步往学生宿舍区撤了回去。');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_normal' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_abandon' });
    const s = engine.store.getState();
    expect(s.npcs.noah.permanentlyRemoved).toBe(true);
    expect(s.npcs.noah.isCompanion).toBe(false);
    expect(s.player.flags.noah_permanently_removed).toBe(true);
    expect(renderNpcRowsHtml(reg, s)).toBe('');
    expect(s.log.slice(-2).map((l) => l.text)).toEqual([
      '我站在窗边看了一眼外面翻涌的灰雾，最后还是拉上了窗帘。',
      '连我自己都不知道能不能活过今天，现在根本没有余力去管别人的死活。',
    ]);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_luggage' });
    expect(engine.store.getState().locationId).toBe('dorm_hub');
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['hub_open_storage', 'hub_go_hall', 'hub_search_luggage', 'hub_sleep_until_morning', 'hub_rest']);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_search_luggage' });
    expect(engine.store.getState().inventory.noah_shampoo ?? 0).toBe(0);
    expect(engine.store.getState().log.at(-1)?.text).toBe('我把带过来的行李箱翻找了一遍，清点出一些能用上的干粮和清水。');
  });

  it('决裂路线（广场奶糖决裂后苏醒）：走廊仅 2 选项，loot/retreat 获得决裂份额并直接进入 dorm_arrival_alone，绝不掉落洗发水', () => {
    for (const route of ['loot', 'retreat'] as const) {
      const { engine } = makeEngine();
      advanceToAwakenCorridor(engine, true);
      expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['awaken_scavenge_alone', 'awaken_retreat_alone']);

      engine.dispatch({ type: 'CHOOSE', choiceId: route === 'loot' ? 'awaken_scavenge_alone' : 'awaken_retreat_alone' });
      const s = engine.store.getState();
      expect(s.locationId).toBe(route === 'loot' ? 'awaken_loot_corridor' : 'awaken_retreat_dorm');
      expect(engine.choiceViews().map((v) => reg_label(engine, v.choice.labelKey))).toEqual(['撤回学生宿舍']);
      if (route === 'loot') {
        expect(engine.choiceViews()[0].choice.id).toBe('loot_retreat_alone');
        engine.dispatch({ type: 'CHOOSE', choiceId: 'loot_retreat_alone' });
      } else {
        expect(engine.choiceViews()[0].choice.id).toBe('retreat_back_alone');
        engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_alone' });
      }
      expect(engine.store.getState().locationId).toBe('dorm_arrival_alone');
      expect(engine.choiceViews().map((v) => reg_label(engine, v.choice.labelKey))).toEqual([
        '虽说闹掰了，还是去打听一下诺亚的下落吧',
        '算了，现在还是先顾好自己',
      ]);
      engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_self' });
      expect(engine.store.getState().quests.side_find_noah_estranged).toBeUndefined();
      expect(engine.choiceViews().map((v) => reg_label(engine, v.choice.labelKey))).toEqual(['开始整理宿舍']);
      engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_luggage' });
      engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_luggage' });
      expect(engine.store.getState().locationId).toBe('dorm_hub');

      engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_search_luggage' });
      expect(engine.store.getState().inventory.noah_shampoo ?? 0).toBe(0);
      expect(engine.store.getState().log.at(-1)?.text).toBe('我把带过来的行李箱翻找了一遍，清点出一些能用上的干粮和清水。');
    }
  });

  it('保底完成：按诺亚状态、态度阈值 60 与是否佩戴手链选取正文，且不追加主动完成的手链归还对话', () => {
    type GuaranteeSetup = { noahStatus: 'coma' | 'normal'; attitude: number; bracelet: boolean };
    const triggerGuarantee = (setup: GuaranteeSetup) => {
      const { engine, reg } = makeEngine();
      engine.dispatch({ type: 'NEW_GAME', seed: 33 });
      engine.store.mutate((s) => {
        s.locationId = 'dorm_hub';
        s.phase = 'world';
        s.npcs.noah.met = true;
        s.npcs.noah.status = setup.noahStatus;
        s.npcs.noah.attitude = setup.attitude;
        s.npcs.noah.affection = Math.floor(setup.attitude);
        s.noahCorruption = 60;
        if (setup.bracelet) {
          s.equipment.accessory = { itemId: 'lina_bracelet', durability: 100, maxDurability: 100 };
        } else {
          delete s.equipment.accessory;
        }
        const deadlineAt = 100 + 2 * 24 * 60;
        s.timedObjectives = {
          find_ailin: { id: 'find_ailin', status: 'active', startedAt: 100, deadlineAt, guaranteeAt: deadlineAt - 60 },
        };
        s.time = deadlineAt - 65;
      });
      const beforeCount = engine.store.getState().log.length;
      engine.effects.dispatch([{ type: 'advanceTime', minutes: 5 }]);
      const after = engine.store.getState();
      return {
        reg,
        after,
        storyKeys: after.log.slice(beforeCount)
          .map((l) => l.key)
          .filter((k) => k.startsWith('lina_ailin.story.'))
          .map((k) => k.replace('lina_ailin.story.', '')),
      };
    };

    const comaWithBracelet = triggerGuarantee({ noahStatus: 'coma', attitude: 15, bracelet: true });
    expect(comaWithBracelet.storyKeys).toEqual([
      'guarantee_1', 'guarantee_2', 'guarantee_leave_coma', 'guarantee_3', 'guarantee_4',
      'guarantee_bracelet', 'guarantee_5', 'guarantee_6', 'guarantee_7',
      'guarantee_coma_1', 'guarantee_coma_2', 'guarantee_coma_3',
    ]);
    for (const key of ['guarantee_leave_coma', 'guarantee_bracelet', 'guarantee_coma_3']) {
      expect(comaWithBracelet.after.log.some((l) => l.key === `lina_ailin.story.${key}`)).toBe(true);
    }
    expect(comaWithBracelet.reg.t('lina_ailin.story.guarantee_1')).toBe('外面的天色暗了下来，距离和莉娜约定的时间还剩最后一个小时。');
    expect(comaWithBracelet.reg.t('lina_ailin.story.guarantee_7')).toBe('「谢谢大家。」莉娜向来帮忙的几个学生鞠了一躬，那几个学生很快就散开回去了。她转过头来对着我说，「也谢谢你。」然后对我鞠了一躬。');
    expect(comaWithBracelet.after.timedObjectives?.find_ailin.completedBy).toBe('guarantee');
    expect(comaWithBracelet.after.codex.entries['npc:ailin']).toBeDefined();
    expect(comaWithBracelet.after.npcs.ailin.status).toBe('coma');
    expect(comaWithBracelet.after.equipment.accessory?.itemId).toBe('lina_braided_bracelet');
    expect(comaWithBracelet.after.inventory.lina_bracelet).toBeUndefined();

    const awakeAt60WithoutBracelet = triggerGuarantee({ noahStatus: 'normal', attitude: 60, bracelet: false });
    expect(awakeAt60WithoutBracelet.storyKeys).toEqual([
      'guarantee_1', 'guarantee_2', 'guarantee_leave_awake', 'guarantee_3', 'guarantee_4',
      'guarantee_5', 'guarantee_6', 'guarantee_7', 'guarantee_awake_1', 'guarantee_awake_2', 'guarantee_awake_3',
    ]);

    const awakeAbove60WithBracelet = triggerGuarantee({ noahStatus: 'normal', attitude: 61, bracelet: true });
    expect(awakeAbove60WithBracelet.storyKeys).toEqual([
      'guarantee_1', 'guarantee_2', 'guarantee_leave_awake', 'guarantee_3', 'guarantee_4',
      'guarantee_bracelet', 'guarantee_5', 'guarantee_6', 'guarantee_7',
      'guarantee_close_1', 'guarantee_close_2', 'guarantee_close_3', 'guarantee_close_4', 'guarantee_close_5', 'guarantee_close_6',
    ]);
    expect(awakeAbove60WithBracelet.reg.t('lina_ailin.story.guarantee_close_6')).toBe('我扭头对莉娜露出了一个歉意的表情，然后跟着诺亚回到了宿舍。');
  });

  it('主动完成艾琳目标仍播放手链归还正文，并完成相同奖励结算', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 34 });
    engine.store.mutate((s) => {
      s.locationId = 'dorm_hub';
      s.phase = 'world';
      s.npcs.noah.status = 'normal';
      s.equipment.accessory = { itemId: 'lina_bracelet', durability: 100, maxDurability: 100 };
      s.timedObjectives = {
        find_ailin: { id: 'find_ailin', status: 'active', startedAt: 100, deadlineAt: 2980, guaranteeAt: 2920 },
      };
      s.time = 500;
    });
    const beforeCount = engine.store.getState().log.length;
    engine.dispatch({ type: 'COMPLETE_TIMED_OBJECTIVE', objectiveId: 'find_ailin' });
    const after = engine.store.getState();
    expect(after.timedObjectives?.find_ailin.completedBy).toBe('player');
    expect(after.log.slice(beforeCount).filter((l) => l.key.startsWith('lina_ailin.story.')).map((l) => l.key))
      .toEqual(Array.from({ length: 7 }, (_, i) => `lina_ailin.story.return_${i + 1}`));
    expect(after.equipment.accessory?.itemId).toBe('lina_braided_bracelet');
    expect(after.inventory.lina_bracelet).toBeUndefined();
  });

  it('全部新增定稿正文（救援 12 段、搜刮正常/决裂、撤回正常/决裂、落点 A/B/C）逐字无标点改动校验', () => {
    const reg = createContentRegistry('zh-CN');
    const dict = reg.i18n.getMessages('zh-CN');
    const plain = (k: string) => richTextToPlain(dict[k]);
    expect(plain('dorm.awaken_loot_corridor.p2')).toBe('我先快步走过去，把碎石堆旁诺亚掉落的小布包捡了起来。拉链没拉严，里面装着他早上带出来的干粮和水壶，还压着一小块用来应急的魔法石。');
    expect(plain('dorm.awaken_loot_corridor.estranged_p4')).toBe('这里不能再待了。我收好东西，趁退路还没被封死，转身沿着侧廊朝学生宿舍区跑去。');
    expect(plain('dorm.awaken_retreat_dorm.p1')).toBe('我盯着广场破口外那片翻涌的灰雾，脚步停在原地。');
    expect(plain('dorm.awaken_retreat_dorm.estranged_p1')).toBe('我看了眼窗外翻涌的灰雾，没再多犹豫。');
    expect(plain('dorm.dorm_arrival_rescue.p1')).toBe('终于撑到了宿舍楼。宿舍楼的魔石灯似乎还在正常运转，一些像是老师一样的人也出现在宿舍附近。灰雾似乎被魔石灯挡在了外面。');
    expect(plain('dorm.dorm_arrival_missing.c_find')).toBe('等稍微整顿一下，还是得去广场找诺亚');
    expect(plain('dorm.dorm_arrival_missing.c_abandon')).toBe('外面的雾太危险了，现在顾不上别人');
    expect(plain('dorm.dorm_hub.c_care')).toBe('照看昏迷的诺亚');
    expect(plain('dorm.dorm_hub.c_check')).toBe('查看诺亚的情况');
    expect(plain('dorm.dorm_hub.c_luggage')).toBe('整理宿舍里的个人物品');
    expect(plain('dorm.dorm_hub.c_rest')).toBe('在床上休息一会儿');
    expect(reg.nodes.has('dorm_hub')).toBe(true);
  });
});

function reg_label(engine: GameEngine, key: string): string {
  return engine.reg.t(key);
}
