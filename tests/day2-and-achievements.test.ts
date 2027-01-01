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

function advanceToMorning(engine: GameEngine, name = '阿岚') {
  engine.dispatch({ type: 'NEW_GAME', seed: 42 });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'train_arrive' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'arrival_go_university' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'enrollment_go_dorm' });
  engine.dispatch({ type: 'SUBMIT_NAME', name });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
}

function advanceToCandy(engine: GameEngine, incidentChoice: string) {
  advanceToMorning(engine);
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  engine.dispatch({ type: 'CHOOSE', choiceId: incidentChoice });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
}

describe('序章第二天五段式流程与决裂分支', () => {
  it('早晨分开出发（不同行、08:30、解锁 map），周边区域中央广场进入绊倒插曲', () => {
    const { engine, reg } = makeEngine();
    advanceToMorning(engine);
    const s = engine.store.getState();
    expect(s.locationId).toBe('prologue_day2_morning');
    expect(s.time).toBe(1440 + 510);
    expect(s.unlockedHud.map).toBe(true);
    expect(s.npcs.noah.isCompanion).toBe(false);
    expect(engine.travelableExits().map((e) => e.targetNodeId)).toEqual(['prologue_plaza_incident']);

    engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
    expect(engine.store.getState().locationId).toBe('prologue_plaza_incident');
    expect(reg.t(engine.currentNode().titleKey)).toBe('奥兰大学 · 中央广场');
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual([
      'plaza_incident_shy',
      'plaza_incident_cough',
      'plaza_incident_shampoo',
    ]);
  });

  it('绊倒三选项好感分别 +0 / +3 / +6，三选一后隐藏原选项、诺亚同行、仅出现「前往集合区」且追加定稿日志', () => {
    const dict = createContentRegistry('zh-CN').i18n.getMessages('zh-CN');
    // 逐字核对绊倒选项与全部追加日志
    expect(dict['prologue.node.prologue_plaza_incident.c_shy']).toBe('有些尴尬地小声让他放开');
    expect(dict['prologue.node.prologue_plaza_incident.c_cough']).toBe('轻咳一声假装无事发生，拉着他离开');
    expect(dict['prologue.node.prologue_plaza_incident.c_shampoo']).toBe('脑子一热，忍不住夸了一句洗发水好闻');
    expect(dict['prologue.node.prologue_plaza_incident.c_go_gather']).toBe('前往集合区');
    expect(richTextToPlain(dict['prologue.node.prologue_plaza_incident.log_shy_1'])).toBe('「我、我没事！」我感觉耳朵有点发烫，赶紧压低声音提醒他，「那个……可以把我放开了吗……」');
    expect(dict['prologue.node.prologue_plaza_incident.log_shy_2']).toBe('诺亚愣了一下，似乎不知道我的话是什么意思，不过倒是把我放开了。');
    expect(dict['prologue.node.prologue_plaza_incident.log_shy_3']).toBe('……看来这家伙是真的一点自觉都没有。');
    expect(dict['prologue.node.prologue_plaza_incident.log_cough_1']).toBe('我轻咳了一声，强装镇定地拍了拍校服上的灰：「不好意思，刚才不小心绊了一下，倒是你没什么事吧？」');
    expect(dict['prologue.node.prologue_plaza_incident.log_cough_2']).toBe('「嗯。」诺亚点点头，把我扶正。');
    expect(dict['prologue.node.prologue_plaza_incident.log_cough_3']).toBe('「周围人有点多，我们先找个地方坐一会儿吧。」我说完就拉着诺亚准备离开这里。');
    expect(dict['prologue.node.prologue_plaza_incident.log_cough_4']).toBe('「可以。」诺亚很自然地跟着我走了，一边走一边还在小声叮嘱，「广场这边是鹅卵石路，走路的时候要小心点哦。」');
    expect(dict['prologue.node.prologue_plaza_incident.log_cough_5']).toBe('听着背后渐渐远去的窃窃私语，以及似乎并不在意的诺亚，我暗自松了口气。');
    expect(dict['prologue.node.prologue_plaza_incident.log_shampoo_1']).toBe('「……没事。话说你用的什么洗发水，味道还挺好闻的。」我说完这句话就后悔了。我在干什么？笔电男大？完了完了，我怎么说话没过脑子啊，诺亚肯定要生气了。');
    expect(dict['prologue.node.prologue_plaza_incident.log_shampoo_2']).toBe('诺亚眨了眨眼，隐约感觉到他好像有些害羞，但是又没表现出来，而是强装镇定似的把我扶正，又抬手捻了一撮自己的头发嗅了嗅，回答道：「我是昨天在宿舍的商店里买的。你要是喜欢的话，回去我分你一点用用吧？」');
    expect(dict['prologue.node.prologue_plaza_incident.log_shampoo_3']).toBe('他露出了一种犯规的微笑脸，我居然奇妙地心动了一下。一时我也不知道该怎么回应，只好干笑了几下。');
    expect(dict['prologue.node.prologue_plaza_incident.log_shampoo_4']).toBe('随后便带着诺亚一块离开了这个小是非之地。');

    const cases: Array<[string, number, number]> = [
      ['plaza_incident_shy', 0, 3],
      ['plaza_incident_cough', 3, 5],
      ['plaza_incident_shampoo', 6, 4],
    ];
    for (const [choiceId, delta, paraCount] of cases) {
      const { engine } = makeEngine();
      engine.dispatch({ type: 'NEW_GAME', seed: 1 });
      advanceToMorning(engine);
      // 早晨前好感为 22（15 + 5 + 2）
      expect(engine.store.getState().npcs.noah.affection).toBe(22);
      engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
      const beforeLogLen = engine.store.getState().log.length;
      engine.dispatch({ type: 'CHOOSE', choiceId });
      const s = engine.store.getState();
      expect(s.npcs.noah.affection).toBe(22 + delta);
      expect(s.npcs.noah.isCompanion).toBe(true);
      expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['plaza_go_gather']);
      const appended = s.log.slice(beforeLogLen);
      expect(appended).toHaveLength(paraCount);
      expect(appended[0].beatStart).toBe(true);
      expect(appended.slice(1).every((l) => !l.beatStart)).toBe(true);
      expect(appended.every((l) => l.style === 'narrative')).toBe(true);

      engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
      expect(engine.store.getState().locationId).toBe('prologue_plaza_candy');
      expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['candy_take', 'candy_mouth']);
    }
  });

  it('奶糖选项一：饱食 +3、好感 +2、追加 2 段，随后出现「等待开学典礼开始」并跳转灾变；正常分支包含诺亚并失联', () => {
    const { engine, reg } = makeEngine();
    advanceToCandy(engine, 'plaza_incident_shy');
    const hungerBefore = engine.store.getState().stats.hunger;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
    expect(engine.store.getState().stats.hunger).toBe(hungerBefore + 3);
    expect(engine.store.getState().npcs.noah.affection).toBe(24); // 22 + 0 + 2
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['candy_wait']);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
    expect(engine.store.getState().locationId).toBe('prologue_day2_disaster');

    const disasterKeys: string[] = [];
    const unsub = engine.bus.on('NODE_ENTERED', () => {});
    void unsub;
    void disasterKeys;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
    const s = engine.store.getState();
    expect(s.locationId).toBe('awaken_corridor');
    expect(s.npcs.noah.status).toBe('missing');
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual([
      'awaken_save_noah',
      'awaken_take_bag',
      'awaken_retreat',
    ]);
    expect(Object.values(s.unlockedHud).every(Boolean)).toBe(true);
    expect(reg.t(reg.nodes.get('awaken_corridor').textKeys[2])).toContain('那是诺亚的包');
  });

  it('奶糖选项二：警告标签、态度 -99 钳制为 0、永久离场、隐藏成就「变态」、决裂分支全文无诺亚', () => {
    const { engine, reg } = makeEngine();
    const unlocked: Array<{ achievementId: string; hidden: boolean }> = [];
    engine.bus.on('ACHIEVEMENT_UNLOCKED', (e) => unlocked.push(e));

    advanceToCandy(engine, 'plaza_incident_shampoo');
    const candyView = engine.choiceViews().find((v) => v.choice.id === 'candy_mouth')!;
    expect(candyView.choice.warningKey).toBe('ui.warning.major_story_impact');
    expect(reg.t(candyView.choice.warningKey!)).toBe('对剧情有重大影响');

    // 决裂后关系面板不显示该 NPC（正常未离场但 <= -20 时则暗锈红标注讨厌）
    const achDef = reg.achievements.get('pervert');
    expect(achDef).toMatchObject({ id: 'pervert', hidden: true });
    expect(reg.t(achDef.titleKey)).toBe('变态');
    expect(reg.t(achDef.descriptionKey)).toBe('说出了不该说的话，彻底失去了诺亚的信任。');
    expect(reg.t('achievement.toast.hidden_unlocked', { name: reg.t(achDef.titleKey) })).toBe('隐藏成就解锁 · 变态');

    const logBefore = engine.store.getState().log.length;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_mouth' });
    const s = engine.store.getState();
    expect(s.npcs.noah.affection).toBe(0);
    expect(s.npcs.noah.attitude).toBe(0);
    expect(s.npcs.noah.relationship).toBe('friend');
    expect(s.npcs.noah.permanentlyRemoved).toBe(true);
    expect(s.npcs.noah.isCompanion).toBe(false);
    expect(s.npcs.noah.status).toBe('estranged');
    expect(s.player.flags.noah_permanently_removed).toBe(true);
    expect(s.achievements.pervert).toEqual({ unlockedAt: s.time });
    expect(unlocked).toEqual([{ achievementId: 'pervert', hidden: true }]);
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['candy_wait']);
    expect(s.log.slice(logBefore).map((l) => l.text)).toEqual([
      '「我想要你嘴里的那颗。」',
      '空气瞬间凝固了。',
      '诺亚举着奶糖的手僵在半空，脸上的笑容突然僵住，和我拉开了距离。',
      '「……阿岚，我没想到你是这样的人？」他的声音明显冷了下来，看我的眼神也不再有温柔的感觉。',
    ]);

    // 重复解锁同一成就不重复派发事件
    engine.effects.dispatch([{ type: 'unlockAchievement', id: 'pervert' }]);
    expect(unlocked).toHaveLength(1);

    // 永久离场后全局跳过：同伴邀请/好感效果不再改变状态
    engine.effects.dispatch([
      { type: 'setNpcCompanion', npcId: 'noah', isCompanion: true },
      { type: 'modifyNpcAffection', npcId: 'noah', delta: 50 },
      { type: 'setNpcStatus', npcId: 'noah', status: 'missing' },
    ]);
    expect(engine.store.getState().npcs.noah).toMatchObject({
      isCompanion: false,
      affection: 0,
      attitude: 0,
      status: 'estranged',
      permanentlyRemoved: true,
    });

    // 决裂路线灾变：独立的 3 段决裂昏迷文案（无 7 段公共文本），无任何「诺亚」/推人桥段
    const logBeforeDisaster = engine.store.getState().log.length;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
    expect(engine.store.getState().locationId).toBe('prologue_day2_disaster');
    const disasterLogs = engine.store.getState().log.slice(logBeforeDisaster);
    expect(disasterLogs.map((l) => l.text)).toEqual([
      '广场中央突然传来一声沉闷的巨响，脚下的石板跟着剧烈一震。',
      '远处中心魔力塔顶端的灯光猛地暗了下去，紧接着，大片厚重的灰白雾气顺着广场边缘翻涌过来，空气一下子变得又冷又沉。周围的人群瞬间乱作一团，喊声和脚步声混在一起。',
      '一股气浪混着碎石迎面扑过来，我下意识抬手护住头往旁边躲，脚下却被绊了一下，整个人重重摔进了旁边教学楼一楼的走廊里。后脑磕在冰冷的地砖上，眼前一黑，很快便没了意识。',
    ]);
    expect(disasterLogs.some((l) => l.text.includes('诺亚'))).toBe(false);
    expect(engine.choiceViews().map((v) => v.choice.id)).toEqual(['disaster_blackout_estranged']);

    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout_estranged' });
    const w = engine.store.getState();
    expect(w.locationId).toBe('awaken_corridor');
    expect(w.npcs.noah.status).not.toBe('missing');
    expect(w.npcs.noah.status).toBe('estranged');
    expect(Object.values(w.unlockedHud).every(Boolean)).toBe(true);
    const awakenLogs = w.log.filter((l) => l.text.startsWith('不知道昏迷了多久') || l.text.startsWith('窗外原本')).map((l) => l.text);
    expect(awakenLogs.some((t) => t.includes('诺亚'))).toBe(false);
    expect(awakenLogs.some((t) => t.includes('小布包'))).toBe(false);
    expect(awakenLogs.at(-1)).toBe('窗外原本晴朗的天空已经彻底不见了，整座校园被厚重的灰雾死死裹住。走廊尽头那盏勉强完好的应急魔石灯正忽明忽暗地闪着，暂时把雾气挡在几步之外。');

    const views = engine.choiceViews();
    expect(views.map((v) => reg.t(v.choice.labelKey))).toEqual([
      '在走廊里搜刮可用物资',
      '趁灰雾还没封死退路，先撤回学生宿舍区',
    ]);
    const h0 = w.stats.hunger;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_scavenge_alone' });
    expect(engine.store.getState().stats.hunger).toBe(h0 - 3);
    void views;
  });

  it('态度下限为 0：负面扣减不会进入负值；未永久离场时仍正常显示关系面板，离场后隐藏', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 5 });
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'noah', met: true },
      { type: 'modifyNpcAffection', npcId: 'noah', delta: -35 },
    ]);
    const npc = engine.store.getState().npcs.noah;
    expect(npc.attitude).toBe(0);
    expect(npc.affection).toBe(0);
    expect(npc.relationship).toBe('friend');
    expect(npc.permanentlyRemoved).toBe(false);
    const html = renderNpcRowsHtml(reg, engine.store.getState());
    expect(html).toContain('<span class="att-stage">陌生</span>');
    expect(html).not.toContain('对你的态度 ·');
    expect(html).toContain('data-attitude-stage="friend"');
    expect(renderNpcRowsHtml(reg, { ...engine.store.getState(), npcs: { noah: { ...npc, permanentlyRemoved: true } } })).toBe('');
  });

  it('全局永久离场规则：绑定 NPC 的触发器与专属彩蛋搜刮池永久跳过该 NPC', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 8 });
    let triggered = 0;
    engine.reg.triggers.register({
      id: 'test_noah_easter_egg',
      on: 'TIME_ADVANCED',
      npcId: 'noah',
      effects: [{ type: 'addItem', itemId: 'rations', count: 1 }],
    });
    // 重新挂载触发器以包含新注册的测试触发器
    engine.triggers.stop();
    engine.triggers.start();
    engine.bus.on('TRIGGER_FIRED', (e) => {
      if (e.triggerId === 'test_noah_easter_egg') triggered++;
    });

    // 洗发水未选广场选项三也在宿舍隐藏搜刮池中（与选项三无关）
    expect(engine.store.getState().inventory.noah_shampoo ?? 0).toBe(0);
    expect(engine.getScavengePoolEntries('dorm_area_hidden').map((e) => e.itemId)).toEqual(['noah_shampoo']);
    expect(engine.rollScavengeDrop('dorm_area_hidden')).toBe('noah_shampoo');

    engine.effects.dispatch([{ type: 'advanceTime', minutes: 10 }]);
    expect(triggered).toBe(1);

    engine.effects.dispatch([{ type: 'removeNpcPermanently', npcId: 'noah' }]);
    engine.effects.dispatch([{ type: 'advanceTime', minutes: 10 }]);
    expect(triggered).toBe(1); // 永久离场后不再触发
    expect(engine.getScavengePoolEntries('dorm_area_hidden')).toEqual([]);
    expect(engine.rollScavengeDrop('dorm_area_hidden')).toBeNull();

    const item = engine.reg.items.get('noah_shampoo');
    expect(item.tags).toContain('giftable');
    expect(engine.reg.t(item.nameKey)).toBe('诺亚用过的洗发水');
    expect(engine.reg.t(item.descKey)).toBe('在宿舍洗漱台边找到的草本洗发水，瓶身还剩大半，闻起来有股很淡的清香。');
  });

  it('成就与诺亚好感状态随存档往返一致', () => {
    const { engine, saves } = makeEngine();
    advanceToMorning(engine);
    engine.effects.dispatch([{ type: 'unlockAchievement', id: 'pervert' }]);
    engine.store.mutate((s) => {
      s.npcs.noah.affection = -30;
      s.npcs.noah.permanentlyRemoved = true;
    });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const loaded = saves.load('manual_1');
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.achievements.pervert).toBeDefined();
    expect(loaded.npcs.noah.affection).toBe(-30);
    expect(loaded.npcs.noah.permanentlyRemoved).toBe(true);
    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
  });

});
