import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, SaveManager, MemoryStorageAdapter, CURRENT_SCHEMA_VERSION, SAVE_VERSION_TAG } from '../src/core';
import type { SaveEnvelope } from '../src/core';
import {
  bagContentsUsed,
  computeTotalLoad,
  getEffectiveEquipStats,
  getItemDisplayDesc,
  getItemDisplayName,
  getItemDisplayRarity,
  getNoahBagReduction,
  isEquippedBroken,
  mainPackUsedSlots,
} from '../src/core/equipment';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg, saves, storage };
}

function advanceToAwakenCorridor(engine: GameEngine) {
  engine.dispatch({ type: 'NEW_GAME', seed: 10 });
  for (const cid of ['departure_go', 'station_board', 'train_arrive', 'arrival_go_university', 'enrollment_go_dorm']) engine.dispatch({ type: 'CHOOSE', choiceId: cid });
  engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' });
  for (const cid of ['dorm_chat_town', 'dorm_chat_ask_lamp', 'dorm_rest']) engine.dispatch({ type: 'CHOOSE', choiceId: cid });
  engine.dispatch({ type: 'TRAVEL', nodeId: 'prologue_plaza_incident' });
  for (const cid of ['plaza_incident_shy', 'plaza_go_gather', 'candy_take', 'candy_wait', 'disaster_blackout']) {
    engine.dispatch({ type: 'CHOOSE', choiceId: cid });
  }
  expect(engine.store.getState().locationId).toBe('awaken_corridor');
}

function advanceToRescueHubAwake(engine: GameEngine) {
  advanceToAwakenCorridor(engine);
  engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_save_noah' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'rescue_return_dorm' });
  engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_rescue_settle' });
  expect(engine.store.getState().locationId).toBe('dorm_hub');
  engine.store.mutate((s) => { s.noahCorruption = 12; });
  engine.simulation.tryAutoWake();
  expect(engine.store.getState().npcs.noah.status).toBe('normal');
  expect(engine.store.getState().npcs.noah.isCompanion).toBe(true);
}

describe('全物品稀有度与定稿文案', () => {
  it('所有物品必填 rarity（四档合法值）且新装备/礼盒名称简介逐字一致', () => {
    const reg = createContentRegistry('zh-CN');
    for (const item of reg.items.all()) {
      expect(['common', 'practical', 'rare', 'unique'], item.id).toContain(item.rarity);
    }
    expect(reg.items.get('equip_uniform_coat').rarity).toBe('common');
    expect(reg.items.get('equip_noah_bag').rarity).toBe('unique');
    expect(reg.items.get('item_wrapped_dress_box').rarity).toBe('unique');
    expect(reg.items.get('wooden_stick')).toMatchObject({ category: 'equipment', slot: 'hand', rarity: 'practical', stats: { attack: 3 } });

    expect(reg.t('equipment.items.equip_uniform_coat.name')).toBe('奥兰大学校服外套');
    expect(reg.t('equipment.items.equip_uniform_coat.desc')).toBe('奥兰大学配发的深灰色毛呢校服外套，面料偏厚，能稍微挡一点风和灰雾。');
    expect(reg.t('equipment.items.equip_noah_bag.name')).toBe('诺亚的包');
    expect(reg.t('equipment.items.equip_noah_bag.desc')).toBe('一只浅米色的帆布斜挎包，包带有些旧，侧面挂着一枚褪了色的小布偶挂件。背在肩上意外地轻巧。');
    expect(reg.t('equipment.items.noah_bag_transformed.name')).toBe('提包');
    expect(reg.t('equipment.items.noah_bag_transformed.desc')).toBe('曾经有另一个主人。');
    expect(reg.t('equipment.items.item_wrapped_dress_box.name')).toBe('系着丝带的服装礼盒');
    expect(reg.t('equipment.items.item_wrapped_dress_box.desc')).toBe('里边装着一套神秘的服装，也不知道莉娜是从哪找来的，或者说她单纯就是随便从自己的箱子里找了个东西包装好后拿出来卖。');
    expect(reg.t('equipment.gift.gift_box_1')).toBe('「这是什么？衣服？既然是{PlayerName}送的那我就收下啦。」');
    expect(reg.t('equipment.gift.gift_box_2')).toBe('诺亚看上去有些兴奋过头了，他把礼盒收下了，坐在床上准备打开。');
    expect(reg.t('equipment.gift.gift_box_3')).toBe('「等等……」我突然有些后悔，想到里边是什么东西我的内心就陷入了挣扎。「等……第二天再打开吧。」我犹豫半天说出了这样的话。');
    expect(reg.t('equipment.gift.gift_morning_1')).toBe('「嗯……」我有些迷迷糊糊地醒了。不知道为何昨晚有些异常的疲惫。几缕阳光洒在我的床上，一闪一闪的。谁在窗户那儿站着？');
    expect(reg.t('equipment.gift.gift_morning_2')).toBe('我努力睁开眼，一个女性的身影。刚睡醒的大脑还完全处理不清逻辑，为什么会有一个女生在这里？');
    expect(reg.t('equipment.gift.gift_morning_3')).toBe('我揉揉眼睛，坐起来，稍微还有点愣神，想着幸好昨天晚上是穿着睡衣睡的。');
    expect(reg.t('equipment.gift.gift_morning_4')).toBe('「美女你……诶？！诺亚？！」我一下子惊醒了。');
    expect(reg.t('equipment.gift.gift_morning_5')).toBe('诺亚穿了一身女仆装，尺寸和他正合适，正对着窗边的镜子穿戴头饰。');
    expect(reg.t('equipment.gift.gift_morning_6')).toBe('「你醒啦？」诺亚没有回头而是继续对着镜子穿那件头饰。');
    expect(reg.t('equipment.gift.gift_morning_7')).toBe('「你居然真的穿上了吗？」我有点明知故问道。');
    expect(reg.t('equipment.gift.gift_morning_8')).toBe('「嗯……因为，毕、毕竟是你送我的礼物……而且昨天都已经收下了，不穿的话，总觉得不太合适……」');
    expect(reg.t('equipment.gift.gift_morning_9')).toBe('窗外清晨的阳光微微照亮诺亚干净白皙的脸庞，脸上的红晕不知是光照出来的还是别的什么。');
    expect(reg.t('equipment.gift.gift_morning_10')).toBe('诺亚戴好发饰，对着镜子松了一口气，耸了耸肩。转过身来看向我。');
    expect(reg.t('equipment.gift.gift_morning_11')).toBe('「怎么样，合适吗？」诺亚声音微微有些发抖。');
    expect(reg.t('equipment.gift.gift_morning_12')).toBe('「合适合适，很漂亮。」我回答道。');
    expect(reg.t('equipment.gift.gift_morning_13')).toBe('诺亚走过来坐在我的床边上：「合适就好，我还担心穿上去会不好看。」');
    expect(reg.t('equipment.gift.gift_morning_14')).toBe('「怎么可能。」我打趣道。');
    expect(reg.t('equipment.gift.gift_morning_15')).toBe('「哼哼。」诺亚闭着嘴轻笑了两声。他看着自己的手，一会捏着一会放下，然后把一只手伸过来拉着我的手说：「谢谢你那天救了我。」');
  });
});

describe('7 格装备系统与默认校服', () => {
  it('开局自动穿戴 4 件默认校服（common 100/100），灾变醒来后耐久降至 25/60/55/80 且外套破损（防御减半、抗雾蚀失效）', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 11 });
    const eq0 = engine.store.getState().equipment;
    expect(eq0.outerwear).toEqual({ itemId: 'equip_uniform_coat', durability: 100, maxDurability: 100 });
    expect(eq0.top).toEqual({ itemId: 'equip_uniform_shirt', durability: 100, maxDurability: 100 });
    expect(eq0.bottom).toEqual({ itemId: 'equip_uniform_pants', durability: 100, maxDurability: 100 });
    expect(eq0.shoes).toEqual({ itemId: 'equip_uniform_shoes', durability: 100, maxDurability: 100 });
    expect(eq0.hand).toBeUndefined();
    expect(eq0.backpack).toBeUndefined();
    expect(eq0.accessory).toBeUndefined();

    const freshCoat = eq0.outerwear!;
    const coatDef = reg.items.get('equip_uniform_coat');
    expect(isEquippedBroken(freshCoat)).toBe(false);
    expect(getEffectiveEquipStats(coatDef, freshCoat)).toMatchObject({ defense: 2, antiCorruptionRate: 0.1 });

    advanceToAwakenCorridor(engine);
    const eq = engine.store.getState().equipment;
    expect(eq.outerwear?.durability).toBe(25);
    expect(eq.top?.durability).toBe(60);
    expect(eq.bottom?.durability).toBe(55);
    expect(eq.shoes?.durability).toBe(80);
    expect(isEquippedBroken(eq.outerwear!)).toBe(true);
    expect(isEquippedBroken(eq.top!)).toBe(false);
    expect(getEffectiveEquipStats(coatDef, eq.outerwear!)).toMatchObject({ defense: 1, antiCorruptionRate: 0 });
  });

  it('支持一键穿戴/卸下长木棍与校服，负重随主背包与包内减重实时刷新', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.effects.dispatch([{ type: 'addItem', itemId: 'wooden_stick', count: 1 }]);
    expect(engine.dispatch({ type: 'EQUIP_ITEM', itemId: 'wooden_stick' })).toBe(true);
    expect(engine.store.getState().equipment.hand).toMatchObject({ itemId: 'wooden_stick', durability: 100, maxDurability: 100 });
    expect(engine.store.getState().inventory.wooden_stick ?? 0).toBe(0);
    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'hand' })).toBe(true);
    expect(engine.store.getState().equipment.hand).toBeUndefined();
    expect(engine.store.getState().inventory.wooden_stick).toBe(1);

    // 卸下外套 -> 回到背包，空出槽位
    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'outerwear' })).toBe(true);
    expect(engine.store.getState().equipment.outerwear).toBeUndefined();
    expect(engine.store.getState().inventory.equip_uniform_coat).toBe(1);

    // 负重：基础 4 + 背包物品 100%
    engine.store.mutate((s) => { s.inventory.rations = 2; });
    expect(engine.store.getState().stats.load).toBeCloseTo(4 + 2 + 0.4 + 0.6, 1);
    expect(computeTotalLoad(reg, engine.store.getState())).toBeCloseTo(7, 1);
  });
});

describe('诺亚的包：双途径获取、6 格减重、未装备虚化占位与永久消失蜕变', () => {
  it('走廊主动拾取直接获得装备并预装原包内物资；救回诺亚抵达宿舍自动获得且防重复', () => {
    const a = makeEngine();
    advanceToAwakenCorridor(a.engine);
    a.engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    const s = a.engine.store.getState();
    expect(s.equipment.backpack?.itemId).toBe('equip_noah_bag');
    expect(s.bagContents).toMatchObject({ rations: 2, moss_water: 2, ember_stone: 1 });
    expect(s.inventory.rations ?? 0).toBe(0);
    expect(s.player.flags.ever_owned_noah_bag).toBe(true);
    // 防重复：再次触发 grantNoahBag 不会叠加
    a.engine.effects.dispatch([{ type: 'grantNoahBag' }]);
    expect(a.engine.store.getState().bagContents.rations).toBe(2);

    const b = makeEngine();
    advanceToRescueHubAwake(b.engine);
    const sb = b.engine.store.getState();
    expect(sb.equipment.backpack?.itemId).toBe('equip_noah_bag');
    expect(sb.bagContents).toMatchObject({ rations: 2, moss_water: 2, ember_stone: 1 });
  });

  it('包内物品装备态按 20% 计入负重（80% 减重）；卸下后按 100% 计入且减重失效', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    const equipped = engine.store.getState();
    // 基础 4 + 包内 (2*1 + 2*1 + 1*1) * 0.2 = 4 + 1 = 5
    expect(computeTotalLoad(reg, equipped)).toBeCloseTo(5, 1);
    expect(equipped.stats.load).toBeCloseTo(5, 1);

    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'backpack' })).toBe(true);
    const unequipped = engine.store.getState();
    expect(unequipped.equipment.backpack).toBeUndefined();
    expect(unequipped.inventory.equip_noah_bag).toBe(1);
    // 基础 4 + 包自重 0.5 + 包内 5*1 = 9.5
    expect(computeTotalLoad(reg, unequipped)).toBeCloseTo(9.5, 1);
    expect(unequipped.stats.load).toBeCloseTo(9.5, 1);
  });

  it('未装备虚化占位：N 件占 N 格（空包占 1 格）；主背包剩余不足时拦截卸下并提示「随身空间不足，无法卸下」', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });

    // N = 3 -> 卸下后主背包占 3 格（先清空先前剧情留下的随身物品）
    engine.store.mutate((s) => { s.inventory = {}; });
    expect(bagContentsUsed(engine.store.getState())).toBe(3);
    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'backpack' })).toBe(true);
    expect(mainPackUsedSlots(engine.store.getState())).toBe(3);

    // 空包 N=0 也占 1 格
    engine.store.mutate((s) => { s.bagContents = {}; });
    expect(mainPackUsedSlots(engine.store.getState())).toBe(1);

    // 重新装备（占用 0 格主背包）后填满主背包到只剩 2 格，再设置包内 3 件 -> 卸下被拦截
    engine.store.mutate((s) => { s.bagContents = { rations: 2, moss_water: 2, ember_stone: 1 }; });
    expect(engine.dispatch({ type: 'EQUIP_ITEM', itemId: 'equip_noah_bag' })).toBe(true);
    engine.store.mutate((s) => {
      s.inventory = { herb: 1, bandage: 1, milk: 1, saltbane: 1, pure_crystal: 1, stone_shard: 1 };
    });
    const toasts: string[] = [];
    engine.bus.on('UI_TOAST', ({ textKey }) => toasts.push(textKey));
    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'backpack' })).toBe(false);
    expect(toasts).toContain('equipment.ui.err_unequip_no_space');
    expect(reg.t('equipment.ui.err_unequip_no_space')).toBe('随身空间不足，无法卸下');
    expect(engine.store.getState().equipment.backpack?.itemId).toBe('equip_noah_bag');

    // 包内只剩 1 件时（需 1 格，剩余 2 格）可以卸下
    engine.store.mutate((s) => { s.bagContents = { rations: 1 }; });
    expect(engine.dispatch({ type: 'UNEQUIP_ITEM', slot: 'backpack' })).toBe(true);
    expect(mainPackUsedSlots(engine.store.getState())).toBe(7);
  });

  it('主背包 / 包内 / 储物箱自由转移：放入 6 格上限，取出后主背包占格与减重同步变化', () => {
    const { engine } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    engine.store.mutate((s) => { s.inventory.rations = 1; s.inventory.milk = 1; });
    // 主背包 -> 包内（rations 已有 2，叠到 3）
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'inventory', to: 'bag', count: 1 })).toBe(true);
    expect(engine.store.getState().bagContents.rations).toBe(3);
    expect(engine.store.getState().inventory.rations ?? 0).toBe(0);
    // 包内 -> 储物箱
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'moss_water', from: 'bag', to: 'storage', count: 2 })).toBe(true);
    expect(engine.store.getState().storage.moss_water).toBe(2);
    expect(engine.store.getState().bagContents.moss_water ?? 0).toBe(0);

    // 填满 6 格后拒绝新物品放入
    engine.store.mutate((s) => {
      s.bagContents = { rations: 1, moss_water: 1, ember_stone: 1, herb: 1, bandage: 1, milk: 1 };
      s.inventory.saltbane = 1;
    });
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'saltbane', from: 'inventory', to: 'bag' })).toBe(false);
  });

  it('诺亚永久离场（noah_permanently_removed / noah_permanently_gone）后，诺亚的包原地蜕变为普通提包（6 格、15% 减重、简介定稿），包内物品保留', () => {
    const { engine, reg } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    const beforeContents = { ...engine.store.getState().bagContents };
    const beforeLoad = engine.store.getState().stats.load;

    engine.effects.dispatch([{ type: 'setFlag', key: 'noah_permanently_removed', value: true }]);
    const s = engine.store.getState();
    expect(getItemDisplayName(reg, s, 'equip_noah_bag')).toBe('提包');
    expect(getItemDisplayDesc(reg, s, 'equip_noah_bag')).toBe('曾经有另一个主人。');
    expect(getItemDisplayRarity('equip_noah_bag', s, reg.items.get('equip_noah_bag'))).toBe('common');
    expect(getNoahBagReduction(s)).toBeCloseTo(0.15);
    expect(s.bagContents).toEqual(beforeContents);
    expect(reg.items.get('equip_noah_bag').stats?.extraSlots).toBe(6);
    // 负重刷新：减重 15% => 包内 5 重按 85% 计 = 4.25 + 基础 4 = 8.25（约 8.3）
    expect(computeTotalLoad(reg, s)).toBeCloseTo(8.3, 1);
    expect(s.stats.load).not.toBe(beforeLoad);

    // 另一种 flag：noah_permanently_gone
    const b = makeEngine();
    advanceToAwakenCorridor(b.engine);
    b.engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    b.engine.effects.dispatch([{ type: 'setFlag', key: 'noah_permanently_gone', value: true }]);
    expect(getItemDisplayName(b.reg, b.engine.store.getState(), 'equip_noah_bag')).toBe('提包');
  });
});

describe('送礼系统与女装礼盒隔日发糖彩蛋', () => {
  it('莉娜以物易物新增限量 1 次：魔石碎屑 ×2 换服装礼盒 ×1，并带无主包裹备注', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 12 });
    engine.store.mutate((s) => { s.inventory.stone_shard = 3; });
    expect(engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'stone_for_dress_box' })).toBe(true);
    expect(engine.store.getState().inventory.item_wrapped_dress_box).toBe(1);
    expect(engine.store.getState().inventory.stone_shard).toBe(1);
    expect(engine.store.getState().player.flags.barter_dress_box_done).toBe(true);
    expect(reg.t('equipment.note.lina_dress_box')).toBe('莉娜灾变前在快递点顺手带回的无主包裹');
    // 限量 1 次
    engine.store.mutate((s) => { s.inventory.stone_shard = 3; });
    expect(engine.dispatch({ type: 'BARTER_ITEM', tradeId: 'stone_for_dress_box' })).toBe(false);
    expect(engine.store.getState().inventory.item_wrapped_dress_box).toBe(1);
  });

  it('诺亚苏醒在场时宿舍出现「赠送礼物」；送礼盒当天触发 3 段定稿文案并记录日期；睡到次日自动触发 15 段晨间文案并解锁隐藏成就「意外合身」', () => {
    const { engine, reg } = makeEngine();
    advanceToRescueHubAwake(engine);
    expect(engine.choiceViews().some((v) => v.choice.id === 'hub_give_gift')).toBe(true);
    expect(reg.t('dorm.dorm_hub.c_gift')).toBe('赠送礼物');
    expect(reg.t('dorm.dorm_hub.c_sleep_morning')).toBe('熄灯睡到第二天清晨');

    engine.store.mutate((s) => {
      s.inventory.item_wrapped_dress_box = 1;
      s.inventory.milk = 1;
      s.npcs.noah.attitude = 40;
      s.npcs.noah.affection = 40;
    });
    const dayBefore = Math.floor(engine.store.getState().time / 1440) + 1;
    const attitudeBefore = engine.store.getState().npcs.noah.attitude;
    expect(engine.dispatch({ type: 'GIVE_GIFT', itemId: 'item_wrapped_dress_box' })).toBe(true);
    let s = engine.store.getState();
    expect(s.inventory.item_wrapped_dress_box ?? 0).toBe(0);
    expect(s.player.flags.noah_gifted_dress_box).toBe(true);
    expect(s.noahDressGiftedDay).toBe(dayBefore);
    expect(s.npcs.noah.attitude).toBe(Math.max(61, Math.ceil(attitudeBefore)));
    expect(s.npcs.noah.unlockedCaps.cap_friend_60).toBe(true);
    expect(s.log.filter((l) => l.key.startsWith('equipment.gift.gift_box_')).map((l) => l.text)).toEqual([
      '「这是什么？衣服？既然是阿岚送的那我就收下啦。」',
      '诺亚看上去有些兴奋过头了，他把礼盒收下了，坐在床上准备打开。',
      '「等等……」我突然有些后悔，想到里边是什么东西我的内心就陷入了挣扎。「等……第二天再打开吧。」我犹豫半天说出了这样的话。',
    ]);

    // 当天不触发晨间剧情
    expect(s.player.flags.noah_dress_morning_done).toBeUndefined();

    // 睡到第二天清晨
    expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_sleep_until_morning' })).toBe(true);
    s = engine.store.getState();
    const dayAfter = Math.floor(s.time / 1440) + 1;
    expect(dayAfter).toBeGreaterThan(dayBefore);
    expect(s.player.flags.noah_dress_morning_done).toBe(true);
    expect(s.npcs.noah.attitude).toBe(60);
    expect(s.achievements.ach_unexpected_fit).toBeDefined();
    expect(reg.t('achievement.entries.unexpected_fit.title')).toBe('意外合身');
    expect(reg.t('achievement.toast.hidden_unlocked', { name: reg.t('achievement.entries.unexpected_fit.title') })).toBe('隐藏成就解锁 · 意外合身');
    const morningTexts = s.log.filter((l) => l.key.startsWith('equipment.gift.gift_morning_')).map((l) => l.text);
    expect(morningTexts).toEqual([
      '「嗯……」我有些迷迷糊糊地醒了。不知道为何昨晚有些异常的疲惫。几缕阳光洒在我的床上，一闪一闪的。谁在窗户那儿站着？',
      '我努力睁开眼，一个女性的身影。刚睡醒的大脑还完全处理不清逻辑，为什么会有一个女生在这里？',
      '我揉揉眼睛，坐起来，稍微还有点愣神，想着幸好昨天晚上是穿着睡衣睡的。',
      '「美女你……诶？！诺亚？！」我一下子惊醒了。',
      '诺亚穿了一身女仆装，尺寸和他正合适，正对着窗边的镜子穿戴头饰。',
      '「你醒啦？」诺亚没有回头而是继续对着镜子穿那件头饰。',
      '「你居然真的穿上了吗？」我有点明知故问道。',
      '「嗯……因为，毕、毕竟是你送我的礼物……而且昨天都已经收下了，不穿的话，总觉得不太合适……」',
      '窗外清晨的阳光微微照亮诺亚干净白皙的脸庞，脸上的红晕不知是光照出来的还是别的什么。',
      '诺亚戴好发饰，对着镜子松了一口气，耸了耸肩。转过身来看向我。',
      '「怎么样，合适吗？」诺亚声音微微有些发抖。',
      '「合适合适，很漂亮。」我回答道。',
      '诺亚走过来坐在我的床边上：「合适就好，我还担心穿上去会不好看。」',
      '「怎么可能。」我打趣道。',
      '「哼哼。」诺亚闭着嘴轻笑了两声。他看着自己的手，一会捏着一会放下，然后把一只手伸过来拉着我的手说：「谢谢你那天救了我。」',
    ]);

    // 再次睡到第二天不会重复触发
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_sleep_until_morning' });
    expect(engine.store.getState().npcs.noah.attitude).toBe(60);
    expect(engine.store.getState().log.filter((l) => l.key.startsWith('equipment.gift.gift_morning_')).length).toBe(15);
  });

  it('诺亚昏迷/永久离场时宿舍不显示「赠送礼物」选项', () => {
    const coma = makeEngine();
    advanceToAwakenCorridor(coma.engine);
    coma.engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_save_noah' });
    coma.engine.dispatch({ type: 'CHOOSE', choiceId: 'rescue_return_dorm' });
    coma.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_rescue_settle' });
    expect(coma.engine.choiceViews().some((v) => v.choice.id === 'hub_give_gift')).toBe(false);

    const estranged = makeEngine();
    advanceToAwakenCorridor(estranged.engine);
    estranged.engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_retreat' });
    estranged.engine.dispatch({ type: 'CHOOSE', choiceId: 'retreat_back_normal' });
    estranged.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_abandon' });
    estranged.engine.dispatch({ type: 'CHOOSE', choiceId: 'arrive_missing_luggage' });
    expect(estranged.engine.choiceViews().some((v) => v.choice.id === 'hub_give_gift')).toBe(false);
  });
});

describe('存档版本 tag 与当前格式往返', () => {
  it('装备、包内容随存档往返一致；缺少版本 tag 的旧档不可用', () => {
    const { engine, saves, storage } = makeEngine();
    advanceToAwakenCorridor(engine);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'awaken_take_bag' });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const env = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    expect(env.versionTag).toBe(SAVE_VERSION_TAG);
    expect(env.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(env.schemaVersion).toBe(12);

    const round = saves.load('manual_1');
    expect(round.equipment).toEqual(engine.store.getState().equipment);
    expect(round.bagContents).toEqual(engine.store.getState().bagContents);
    expect(round.equipment.outerwear?.durability).toBe(25);

    const legacy = JSON.parse(JSON.stringify(env));
    delete legacy.versionTag;
    storage.setItem('save:manual_2', JSON.stringify(legacy));
    expect(() => saves.load('manual_2')).toThrow('因破坏性变动，存档不可用');
    expect(saves.list().find((x) => x.slotId === 'manual_2')?.incompatible).toBe(true);
  });
});
