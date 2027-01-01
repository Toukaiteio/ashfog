import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, SaveManager, MemoryStorageAdapter } from '../src/core';
import type { EventChoice } from '../src/core/types';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg };
}

/** 奶糖决裂 → 直接进入灾变 → 「……」昏迷 → awaken_corridor（决裂线） */
function advanceToEstrangedAwaken(engine: GameEngine) {
  engine.dispatch({ type: 'NEW_GAME', seed: 7 });
  for (const c of ['departure_go', 'station_board', 'train_arrive', 'arrival_go_university', 'enrollment_go_dorm']) engine.dispatch({ type: 'CHOOSE', choiceId: c });
  engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_cough' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
  expect(engine.store.getState().locationId).toBe('prologue_plaza_candy');
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_mouth' });
  expect(engine.store.getState().player.flags.noah_permanently_removed).toBe(true);
  engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
}

function labelsOf(choices: readonly EventChoice[], reg: ReturnType<typeof createContentRegistry>): string[] {
  return choices.map((c) => reg.t(c.labelKey));
}

describe('决裂线灾变穿帮修复与“寻找诺亚”支线闭环补丁', () => {
  it('1. 灾变节点决裂变体仅输出 3 段定稿独立文案，不出现公共段与诺亚推人桥段；正常路线文案不变', () => {
    const { engine, reg } = makeEngine();
    advanceToEstrangedAwaken(engine);

    expect(engine.store.getState().locationId).toBe('prologue_day2_disaster');
    const logBefore = engine.store.getState().log.length - 3; // 灾变节点新追加的正文 3 段
    const disasterBody = engine.store.getState().log.slice(logBefore).map((l) => l.text);
    expect(disasterBody).toEqual([
      '广场中央突然传来一声沉闷的巨响，脚下的石板跟着剧烈一震。',
      '远处中心魔力塔顶端的灯光猛地暗了下去，紧接着，大片厚重的灰白雾气顺着广场边缘翻涌过来，空气一下子变得又冷又沉。周围的人群瞬间乱作一团，喊声和脚步声混在一起。',
      '一股气浪混着碎石迎面扑过来，我下意识抬手护住头往旁边躲，脚下却被绊了一下，整个人重重摔进了旁边教学楼一楼的走廊里。后脑磕在冰冷的地砖上，眼前一黑，很快便没了意识。',
    ]);
    expect(disasterBody.join('')).not.toContain('诺亚');
    expect(disasterBody.join('')).not.toContain('推了');

    // 走廊醒来：正文与选项均无诺亚、无小布包，仅保留两个决裂选项
    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout_estranged' });
    const s = engine.store.getState();
    expect(s.locationId).toBe('awaken_corridor');
    const views = engine.choiceViews();
    expect(labelsOf(views.map((v) => v.choice), reg)).toEqual(['在走廊里搜刮可用物资', '趁灰雾还没封死退路，先撤回学生宿舍区']);

    const awakenBody = s.log.slice(-2).map((l) => l.text).join('');
    expect(awakenBody).not.toContain('诺亚');
    expect(awakenBody).not.toContain('小布包');
    expect(labelsOf(views.map((v) => v.choice), reg).join('')).not.toContain('诺亚');
    expect(labelsOf(views.map((v) => v.choice), reg).join('')).not.toContain('小布包');
    expect(s.npcs.noah.permanentlyRemoved).toBe(true);
    expect(s.npcs.noah.status).toBe('estranged');

    // 正常路线不受影响：仍然是 7 段公共 + 6 段救援文本、昏迷后 3 个选项
    const normal = makeEngine();
    normal.engine.dispatch({ type: 'NEW_GAME', seed: 8 });
    for (const c of ['departure_go', 'station_board', 'train_arrive', 'arrival_go_university', 'enrollment_go_dorm']) normal.engine.dispatch({ type: 'CHOOSE', choiceId: c });
    normal.engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
    for (const c of ['dorm_chat_town', 'dorm_chat_ask_lamp', 'dorm_rest']) normal.engine.dispatch({ type: 'CHOOSE', choiceId: c });
    normal.engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
    normal.engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_cough' });
    normal.engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
    normal.engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
    normal.engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
    const nNode = normal.engine.currentNode();
    expect(nNode.textVariants?.find((v) => (v.condition as { hasFlag?: string }).hasFlag === 'noah_permanently_removed')).toBeTruthy();
    const nTexts = (nNode.textVariants?.[0]?.textKeys ?? []).map((k) => normal.reg.t(k)).join('');
    expect(nTexts).not.toContain('诺亚');
    expect(normal.reg.t(`${nNode.textKeys[0]}`)).toContain('开学典礼正式开始');
    expect(normal.engine.choiceViews().map((v) => v.choice.id)).toEqual(['disaster_blackout']);
    normal.engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
    expect(normal.engine.choiceViews().map((v) => v.choice.id)).toEqual(['awaken_save_noah', 'awaken_take_bag', 'awaken_retreat']);
  });

  it('2. dorm_arrival_alone 二选一：选打听接取 side_find_noah_estranged 并追加定稿日志，选顾好自己不接取支线', () => {
    const { engine, reg } = makeEngine();
    // 选打听分支
    advanceToEstrangedAwaken(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout_estranged' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_scavenge_alone' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'loot_retreat_alone' });
    expect(engine.store.getState().locationId).toBe('dorm_arrival_alone');

    const node = engine.currentNode();
    const bodyKeys = node.textVariants?.[0]?.textKeys ?? node.textKeys;
    expect(bodyKeys.map((k) => reg.t(k))).toEqual([
      '终于撑到了宿舍楼。宿舍楼的魔石灯似乎还在正常运转，一些像是老师一样的人也出现在宿舍附近。灰雾似乎被魔石灯挡在了外面。',
      '我推开宿舍门走进去，径直走到自己床边坐下，揉了揉还在发疼的后脑。',
      '屋里静悄悄的。靠窗那张床铺整整齐齐，桌角还放着早上留下的新生手册。想到之前闹得那么僵，我心里说不上是什么滋味，但外面出了这么大的事，他也不知道有没有跑回来。',
    ]);
    expect(engine.choiceViews().map((v) => reg.t(v.choice.labelKey))).toEqual([
      '虽说闹掰了，还是去打听一下诺亚的下落吧',
      '算了，现在还是先顾好自己',
    ]);

    const logLen = engine.store.getState().log.length;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_find' });
    const s = engine.store.getState();
    expect(s.quests.side_find_noah_estranged).toMatchObject({ status: 'active' });
    expect(reg.quests.get('side_find_noah_estranged').type).toBe('side');
    expect(reg.t('quest.entries.side_find_noah_estranged.title')).toBe('确认诺亚的下落');
    expect(reg.t('quest.entries.side_find_noah_estranged.desc')).toBe('虽然之前闹得很不愉快，但灾变来得太突然，还是去宿舍楼大厅找老师和同学打听一下他有没有平安回来。');
    expect(s.log.slice(logLen).map((l) => l.text)).toEqual([
      '虽然之前闹得很不愉快，但真出了这种事，心里还是有点放不下。',
      '先整理一下屋里的东西，一会儿下楼去大厅问问老师和同学，看有没有人见过他吧。',
    ]);
    expect(engine.choiceViews().map((v) => reg.t(v.choice.labelKey))).toEqual(['开始整理宿舍']);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_luggage' });
    expect(engine.store.getState().locationId).toBe('dorm_hub');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_search_luggage' });
    expect(engine.store.getState().inventory.noah_shampoo ?? 0).toBe(0);
    expect(engine.store.getState().log.at(-1)?.text).toBe('我把带过来的行李箱翻找了一遍，清点出一些能用上的干粮和清水。');

    // 选「先顾好自己」分支
    const second = makeEngine();
    advanceToEstrangedAwaken(second.engine);
    second.engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout_estranged' });
    second.engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_retreat_alone' });
    second.engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_alone' });
    const len2 = second.engine.store.getState().log.length;
    second.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_self' });
    expect(second.engine.store.getState().quests.side_find_noah_estranged).toBeUndefined();
    expect(second.engine.store.getState().log.slice(len2).map((l) => l.text)).toEqual([
      '连我自己都不知道能不能安稳撑过今天，还是先整理好手头的东西，顾好自己再说。',
    ]);
    expect(second.engine.choiceViews().map((v) => second.reg.t(v.choice.labelKey))).toEqual(['开始整理宿舍']);
    second.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_luggage' });
    second.engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_search_luggage' });
    expect(second.engine.store.getState().inventory.noah_shampoo ?? 0).toBe(0);
  });

  it('3. 宿舍楼大厅打听无果一次性事件：耗时 20 分钟、污染不涨、failQuest 关闭、标记永久隐藏且诺亚不回归', () => {
    const { engine, reg } = makeEngine();
    advanceToEstrangedAwaken(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout_estranged' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_retreat_alone' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_alone' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_find' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_luggage' });
    engine.store.mutate((s) => {
      s.player.flags.horl_known = true;
      s.player.flags.lina_known = true;
    });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    expect(engine.store.getState().locationId).toBe('dorm_hall');

    const viewBefore = engine.choiceViews().find((v) => v.choice.id === 'hall_ask_noah_estranged');
    expect(viewBefore).toBeTruthy();
    expect(reg.t(viewBefore!.choice.labelKey)).toBe('向楼里的老师和同学打听诺亚的下落');

    const before = { ...engine.store.getState() };
    const timeBefore = before.time;
    const corruptionBefore = before.stats.corruption ?? 0;
    const questEvents: Array<{ questId: string; action: string }> = [];
    engine.bus.on('QUEST_UPDATED', (e) => questEvents.push(e));

    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_ask_noah_estranged' });
    const after = engine.store.getState();
    expect(after.time - timeBefore).toBe(20);
    // 大厅魔石灯庇护 Buff 每 20 分钟自然恢复约 1 点污染；本选项自身绝不增加污染
    expect(after.stats.corruption ?? 0).toBeLessThanOrEqual(corruptionBefore);
    expect(after.quests.side_find_noah_estranged.status).toBe('failed');
    expect(after.player.flags.noah_estranged_search_failed).toBe(true);
    expect(questEvents.at(-1)).toEqual({ questId: 'side_find_noah_estranged', action: 'failed' });
    expect(reg.t('ui.quest_toast.failed', { name: reg.t('quest.entries.side_find_noah_estranged.title') })).toBe('任务结束 · 确认诺亚的下落');

    expect(after.log.slice(-4).map((l) => l.text)).toEqual([
      '我在大厅里转了一圈，把能问的老师和几个从广场跑回来的新生都问了一遍。',
      '霍尔老师翻了翻手里刚登记的留宿名单，摇了摇头说没见过这个名字；莉娜也帮着回忆了半天，说进楼的人里确实没有留着微长淡色头发的男生。',
      '「广场那边的雾现在厚得很，没能第一时间跑回来的，一时半会儿恐怕很难再找到了。」霍尔老师收起名单，语气沉了沉，「别想太多，先顾好眼前吧。」',
      '我站在大厅边沉默了一会儿，没再多问。既然找不到，这件事也只能先这样了。',
    ]);

    // 永久隐藏：返回房间再回大厅也不出现
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hall_back_to_room' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    expect(engine.choiceViews().some((v) => v.choice.id === 'hall_ask_noah_estranged')).toBe(false);
    // 诺亚维持永久离场、不回归
    expect(after.npcs.noah.permanentlyRemoved).toBe(true);
    expect(after.npcs.noah.status).toBe('estranged');
    expect(after.npcs.noah.isCompanion).toBe(false);
  });

  it('4. 未接取支线（选顾好自己 / 正常路线 / 放弃救人路线）时大厅均不显示该打听选项', () => {
    // 选顾好自己
    const self = makeEngine();
    advanceToEstrangedAwaken(self.engine);
    self.engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout_estranged' });
    self.engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_retreat_alone' });
    self.engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_alone' });
    self.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_self' });
    self.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_alone_luggage' });
    self.engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    expect(self.engine.choiceViews().some((v) => v.choice.id === 'hall_ask_noah_estranged')).toBe(false);

    // 正常路线回大厅
    const normal = makeEngine();
    normal.engine.dispatch({ type: 'NEW_GAME', seed: 2 });
    normal.engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    expect(normal.engine.choiceViews().some((v) => v.choice.id === 'hall_ask_noah_estranged')).toBe(false);

    // 放弃救人路线（失联落点放弃 -> 永久移除诺亚 -> dorm_hub -> dorm_hall）：未接取本支线，不显示该选项
    const abandon = makeEngine();
    abandon.engine.dispatch({ type: 'NEW_GAME', seed: 3 });
    abandon.engine.effects.dispatch([
      { type: 'setFlag', key: 'prologue_completed', value: true },
      { type: 'removeNpcPermanently', npcId: 'noah' },
      { type: 'gotoNode', nodeId: 'dorm_hub' },
    ]);
    abandon.engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_go_hall' });
    expect(abandon.engine.store.getState().player.flags.noah_permanently_removed).toBe(true);
    expect(abandon.engine.choiceViews().some((v) => v.choice.id === 'hall_ask_noah_estranged')).toBe(false);
  });
});
