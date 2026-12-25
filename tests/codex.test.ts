import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  CURRENT_SCHEMA_VERSION,
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
  getCodexUnreadCount,
  getUnlockedStages,
} from '../src/core';
import type { SaveEnvelope } from '../src/core';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg, saves, storage };
}

describe('JRPG 分阶段图鉴（Codex）核心与数据', () => {
  it('所有定稿词条与阶段文本逐字一致，物品词条描述与 items.ts 一致', () => {
    const reg = createContentRegistry('zh-CN');
    const cases: Array<[string, string, string]> = [
      ['loc:poplar_town', '', '我从小长大的地方，我的父母在那里，我的同学与许多朋友都在那里。镇子并不大，但是充满了我幸福的回忆。'],
      ['loc:oran_city', '', '我大学所在的城市，远离家乡。充满了许多我没见过的新奇东西。城市很繁华，有很多人居住在这里。'],
      ['loc:dorm_area', '', '奥兰大学的宿舍，存放了一些我带来的个人用品。'],
      ['loc:dorm_area', 'after_disaster', '灾变前我把随身带的行李、衣物和一些零碎用品都留在了宿舍里。如果雾还没把那边完全封死，回去或许能翻出点用得上的东西。'],
      ['loc:central_plaza', '', '学校举行各种活动的地方。'],
      ['loc:central_plaza', 'magic_tower_site', '广场正中矗立着奥兰市的魔力塔，平时总是聚满来往的学生。'],
      ['loc:central_plaza', 'after_disaster', '魔力塔出事后，整片广场已经被浓重的灰雾彻底裹住了。诺亚最后也是在这里被雾吞没的。'],
      ['npc:noah', '', '我在奥兰大学的室友，同样是新生。刚遇到他时，我差点以为他是个女生。'],
      ['npc:noah', 'close_friend', '他很照顾我也帮过我很多，是我非常要好的朋友。'],
      ['term:mana_card', '', '用来存克朗的小卡片。'],
      ['term:magic_tower', '', '矗立在奥兰大学中央广场的高塔，整座奥兰市的魔力中枢。平时塔顶的聚能环一直亮着淡蓝色的光，维系着城里的魔石设施。'],
      ['term:magic_tower', 'collapsed', '塔顶的聚能环在开学典礼前突然失控变红，紧接着裂开了口子，大股灰雾就是从那里喷涌出来的。'],
      ['term:ashfog', '', '魔力塔出事后从裂口涌出来的灰白色浓雾，进入后会浑身逐渐僵硬。'],
    ];
    for (const [id, stageId, expected] of cases) {
      const entry = reg.glossary.get(id);
      if (!stageId) expect(reg.t(entry.baseDescriptionKey)).toBe(expected);
      else {
        const stage = (entry.stages ?? []).find((s) => s.id === stageId)!;
        expect(stage, `${id}#${stageId}`).toBeDefined();
        expect(reg.t(stage.textKey)).toBe(expected);
      }
    }

    const itemCases: Array<[string, string, string]> = [
      ['item:oran_ticket', 'oran_ticket', '印着细密魔力纹路的薄卡片，检票上车后就会失效。'],
      ['item:warm_bread', 'warm_bread', '诺亚提前买好的松软面包，还带着余温。趁热吃掉能垫垫肚子，也能补点营养。'],
      ['item:ember_stone', 'ember_stone', '储存着魔力的晶石。除了给魔石灯和结界充能外，紧急时也能拿来应急。'],
      ['item:moss_water', 'moss_water', '装在简易水壶里的干净饮用水，能补充水分，缓解口渴。'],
      ['item:rations', 'rations', '耐放的便携口粮，口感偏硬，但很顶饿，适合带在路上应急。'],
    ];
    for (const [gid, iid, expected] of itemCases) {
      expect(reg.t(reg.items.get(iid).descKey)).toBe(expected);
      const g = reg.glossary.get(gid);
      expect(g.type).toBe('item');
      expect(g.linkedItemId).toBe(iid);
      expect(reg.t(g.baseDescriptionKey)).toBe(expected);
    }
  });

  it('属性展示名为饱食/水分/营养，界面文案全局无「饮食」「饮水」残留', () => {
    const reg = createContentRegistry('zh-CN');
    expect(reg.t('stat.hunger.name')).toBe('饱食');
    expect(reg.t('stat.thirst.name')).toBe('水分');
    expect(reg.t('stat.nutrition.name')).toBe('营养');
    const dict = reg.i18n.getMessages('zh-CN');
    for (const [k, v] of Object.entries(dict)) {
      expect(v.includes('饮食'), k).toBe(false);
      expect(v.includes('饮水'), k).toBe(false);
    }
  });

  it('unlockGlossary / unlockGlossaryStage 幂等与自动解锁语义正确，派发 CODEX_UPDATED 并维护未读', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    const events: Array<{ entryId: string; isNew: boolean; stageId?: string }> = [];
    engine.bus.on('CODEX_UPDATED', (e) => events.push(e));

    // 未解锁词条直接追加阶段 -> 自动先解锁词条（isNew: true，只发一次事件）
    engine.effects.dispatch([{ type: 'unlockGlossaryStage', entryId: 'loc:dorm_area', stageId: 'after_disaster' }]);
    expect(events).toEqual([{ entryId: 'loc:dorm_area', isNew: true }]);
    let prog = engine.store.getState().codex.entries['loc:dorm_area'];
    expect(prog).toMatchObject({ unlockedStages: ['after_disaster'], unread: true });
    expect(reg.t('glossary.entries.dorm_area.stage_after_disaster')).toBeTruthy();

    // 重复 unlockGlossary 与重复 stage 均忽略，不发新事件
    engine.effects.dispatch([{ type: 'unlockGlossary', entryId: 'loc:dorm_area' }]);
    engine.effects.dispatch([{ type: 'unlockGlossaryStage', entryId: 'loc:dorm_area', stageId: 'after_disaster' }]);
    expect(events).toHaveLength(1);

    // 再追加一个已存在但未解锁的 stage -> isNew: false，携带 stageId，unread 重新变 true
    engine.dispatch({ type: 'MARK_CODEX_READ', entryId: 'loc:dorm_area' });
    expect(engine.store.getState().codex.entries['loc:dorm_area'].unread).toBe(false);

    engine.effects.dispatch([{ type: 'unlockGlossaryStage', entryId: 'npc:noah', stageId: 'close_friend' }]); // 未解锁 -> 新建并带 stage
    // 需求：若词条未解锁先自动解锁再追加该阶段；首次归为 isNew: true，同时 unlockedStages 含该 stage
    prog = engine.store.getState().codex.entries['npc:noah'];
    expect(prog.unlockedStages).toEqual(['close_friend']);

    engine.effects.dispatch([{ type: 'unlockGlossary', entryId: 'npc:noah' }]);
    expect(engine.store.getState().codex.entries['npc:noah'].unlockedStages).toEqual(['close_friend']);

    expect(getCodexUnreadCount(engine.store.getState().codex)).toBe(2);
    engine.dispatch({ type: 'MARK_ALL_CODEX_READ' });
    expect(getCodexUnreadCount(engine.store.getState().codex)).toBe(0);

    const stages = getUnlockedStages(reg.glossary.get('npc:noah'), prog);
    expect(stages.map((s) => s.id)).toEqual(['close_friend']);
  });

  it('序章初遇诺亚仅显示基础描述（不剧透 close_friend）；关系达到 friend 自动解锁并派发 CODEX_UPDATED；手动 unlockGlossaryStage 亦可用', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 11 });
    const events: Array<{ entryId: string; isNew: boolean; stageId?: string }> = [];
    engine.bus.on('CODEX_UPDATED', (e) => events.push(e));

    // 序章宿舍初遇诺亚：仅基础描述，无任何阶段
    engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'train_arrive' });
    expect(engine.store.getState().codex.entries['npc:noah']).toBeDefined();
    expect(engine.store.getState().codex.entries['npc:noah'].unlockedStages).toEqual([]);

    // 自动路径：把诺亚关系抬到 friend（ affection >= friend 阈值）-> close_friend 自动解锁
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 100 }]);
    let prog = engine.store.getState().codex.entries['npc:noah'];
    expect(prog.unlockedStages).toEqual(['close_friend']);
    expect(events.some((e) => e.entryId === 'npc:noah' && e.stageId === 'close_friend')).toBe(true);
    expect(getUnlockedStages(reg.glossary.get('npc:noah'), prog).map((s) => reg.t(s.textKey))).toEqual([
      '他很照顾我也帮过我很多，是我非常要好的朋友。',
    ]);

    // 手动路径：重置一个新档，直接 unlockGlossaryStage 也能追加该阶段
    const engine2 = makeEngine().engine;
    engine2.dispatch({ type: 'NEW_GAME', seed: 12 });
    engine2.effects.dispatch([{ type: 'unlockGlossary', entryId: 'npc:noah' }]);
    const events2: Array<{ entryId: string; stageId?: string }> = [];
    engine2.bus.on('CODEX_UPDATED', (e) => events2.push(e));
    engine2.effects.dispatch([{ type: 'unlockGlossaryStage', entryId: 'npc:noah', stageId: 'close_friend' }]);
    expect(engine2.store.getState().codex.entries['npc:noah'].unlockedStages).toEqual(['close_friend']);
    expect(events2).toEqual([{ entryId: 'npc:noah', isNew: false, stageId: 'close_friend' }]);
  });

  it('走通序章：各阶段解锁对应词条/阶段，醒来后查看宿舍区/中央广场段落完整且顺序正确', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 3 });

    // 起点：白杨镇
    expect(Object.keys(engine.store.getState().codex.entries)).toEqual(['loc:poplar_town']);

    // 车站：奥兰市 + 魔导卡
    engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' });
    const stKeys = Object.keys(engine.store.getState().codex.entries);
    expect(stKeys).toContain('loc:oran_city');
    expect(stKeys).toContain('term:mana_card');
    // 车站尚未解锁魔力塔
    expect(stKeys).not.toContain('term:magic_tower');

    // 列车：自动解锁物品图鉴 奥兰市车票
    engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    expect(engine.store.getState().codex.entries['item:oran_ticket']).toBeDefined();

    // 宿舍：诺亚 + 宿舍区 + 面包物品词条
    engine.dispatch({ type: 'CHOOSE', choiceId: 'train_arrive' });
    const dmKeys = Object.keys(engine.store.getState().codex.entries);
    expect(dmKeys).toEqual(expect.arrayContaining(['npc:noah', 'loc:dorm_area', 'item:warm_bread']));

    // 宿舍互动：完成聊天两阶段（不再直接解锁魔力塔）
    engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_town' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_chat_ask_lamp' });
    expect(engine.store.getState().codex.entries['term:magic_tower']).toBeUndefined();

    // 次日早晨：中央广场解锁；诺亚阶段仍为空（close_friend 序章不解锁）
    engine.dispatch({ type: 'CHOOSE', choiceId: 'dorm_rest' });
    expect(engine.store.getState().codex.entries['loc:central_plaza']).toBeDefined();
    expect(engine.store.getState().codex.entries['npc:noah'].unlockedStages).toEqual([]);

    // 点击中央广场 -> 绊倒插曲（选咳嗽）-> 集合区奶糖（接过奶糖）-> 灾变 -> 中央广场追加 magic_tower_site
    engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_incident_cough' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'plaza_go_gather' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_take' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'candy_wait' });
    expect(engine.store.getState().codex.entries['loc:central_plaza'].unlockedStages).toEqual(['magic_tower_site']);

    // 昏迷醒来 -> 灰雾解锁 + 词条阶段追加；诺亚仍无阶段（不剧透 close_friend）
    engine.dispatch({ type: 'CHOOSE', choiceId: 'disaster_blackout' });
    const codex = engine.store.getState().codex;
    expect(codex.entries['term:ashfog']).toBeDefined();
    expect(codex.entries['loc:dorm_area'].unlockedStages).toEqual(['after_disaster']);
    expect(codex.entries['loc:central_plaza'].unlockedStages).toEqual(['magic_tower_site', 'after_disaster']);
    expect(codex.entries['npc:noah'].unlockedStages).toEqual([]);
    expect(codex.entries['term:magic_tower'].unlockedStages).toEqual(['collapsed']);
  });

  it('schemaVersion 4 -> 5 -> 6 旧档自动补齐空 codex 与 achievements 并可直接加载，数据随存档往返一致', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 9 });
    engine.effects.dispatch([{ type: 'unlockGlossary', entryId: 'loc:poplar_town' }]);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    // 读写一致
    const loaded = saves.load('manual_1');
    expect(loaded.codex.entries['loc:poplar_town']).toBeDefined();

    // 构造 v4 存档（无 codex）
    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    const v4 = JSON.parse(JSON.stringify(env));
    v4.schemaVersion = 4;
    delete v4.state.codex;
    storage.setItem('save:manual_1', JSON.stringify(v4));

    const migrated = saves.load('manual_1');
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.codex).toEqual({ entries: {} });
    expect(migrated.achievements).toEqual({});
    expect(() => engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' })).not.toThrow();
  });
});
