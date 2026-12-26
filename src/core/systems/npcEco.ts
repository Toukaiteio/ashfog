import type { GameEngine } from '../GameEngine';
import type { Effect, GameState } from '../types';
import type { BulletinNote, RegionDayModifier, VeraOrder } from './config';
import { HORL_MODIFIER_LABEL, LINA_DEMAND_POOL, LINA_OFFER_POOL, LORE_FRAGMENT_SETS } from './config';

export function currentDay(s: GameState): number {
  return Math.floor(s.time / 1440) + 1;
}

function attitudeValue(engine: GameEngine, npcId: string): { value: number; stage: string } {
  const npc = engine.store.getState().npcs[npcId];
  if (!npc) return { value: 0, stage: 'friend' };
  return { value: npc.attitude ?? npc.affection ?? 0, stage: npc.attitudeStage ?? 'friend' };
}

export function npcAttitudeReached(engine: GameEngine, npcId: string, targetStage: string): boolean {
  const { value, stage } = attitudeValue(engine, npcId);
  const rank: Record<string, number> = { friend: 1, above_friend: 2, like: 3, adore: 4 };
  if (rank[stage]) return rank[stage] >= (rank[targetStage] ?? 1);
  return targetStage === 'above_friend' ? value >= 60 : value >= 40;
}

/** 换日/进入大厅时刷新动态生态（随身记录，不绑家具） */
export function refreshNpcDynamic(engine: GameEngine): void {
  const s = engine.store.getState();
  const day = currentDay(s);
  const dyn = s.npcDynamic;
  const needBulletin = (dyn.bulletinDay ?? 0) !== day || !dyn.bulletinNotes;
  const needHall = dyn.lastRefreshDay !== day;
  const needLina = (dyn.linaNextDemandDay ?? 0) <= day;
  if (!needBulletin && !needHall && !needLina) return;

  engine.store.mutate((st) => {
    st.npcDynamic.lastRefreshDay = day;
    if (needLina || st.npcDynamic.linaDemandIds.length === 0) {
      const demandCount = 1 + Math.floor(engine.rng.next() * 2);
      const demand = new Set<string>();
      while (demand.size < demandCount) {
        demand.add(LINA_DEMAND_POOL[Math.floor(engine.rng.next() * LINA_DEMAND_POOL.length)]);
      }
      st.npcDynamic.linaDemandIds = [...demand];
      // 1~2 天后再次刷新急需
      st.npcDynamic.linaNextDemandDay = day + 1 + (engine.rng.next() < 0.5 ? 0 : 1);
    }
    const offerCount = 4 + Math.floor(engine.rng.next() * 3);
    const offers = new Set<string>();
    while (offers.size < offerCount) {
      offers.add(LINA_OFFER_POOL[Math.floor(engine.rng.next() * LINA_OFFER_POOL.length)]);
    }
    st.npcDynamic.linaOfferIds = [...offers];

    // 薇拉委托：完成首单（或已有轮换委托）后按轮换补充新委托
    if (st.player.flags.vera_first_order_done && (!st.npcDynamic.veraOrder || st.npcDynamic.veraOrder.completed)) {
      st.npcDynamic.veraOrder = rollVeraOrder(engine);
    }

    st.npcDynamic.hallScoutingByRegion = {
      water_room: 'normal',
      corridor_dorm: rollModifier(engine.rng.next()),
      keeper_room: rollModifier(engine.rng.next()),
      boiler_room: rollModifier(engine.rng.next()),
      study_room: 'normal',
      rooftop: rollModifier(engine.rng.next()),
      dorm_outskirts: rollModifier(engine.rng.next()),
      campus_shop: rollModifier(engine.rng.next()),
      teaching_corridor: rollModifier(engine.rng.next()),
      shed_yard: rollModifier(engine.rng.next()),
      clinic_wing: rollModifier(engine.rng.next()),
      bleachers: rollModifier(engine.rng.next()),
    };

    if (needBulletin) {
      st.npcDynamic.bulletinDay = day;
      st.npcDynamic.bulletinNotes = buildBulletinNotes(engine, day, (st.evacStep ?? 0) >= 1);
    }
  });
}

function rollModifier(roll: number): RegionDayModifier {
  if (roll < 0.34) return 'normal';
  if (roll < 0.5) return 'dense_fog';
  if (roll < 0.66) return 'high_threat';
  if (roll < 0.84) return 'rich_loot';
  return 'rare_trace';
}

function rollVeraOrder(engine: GameEngine): VeraOrder {
  const orders: Array<Omit<VeraOrder, 'completed'>> = [
    { id: 'vera_herb', requireItemId: 'herb', requireCount: 2, rewardDesc: '医用蒸馏水 ×1 · 碎布料 ×2', rewardItems: [{ itemId: 'distilled_water', count: 1 }, { itemId: 'mat_cloth', count: 2 }], attitudeDelta: 3 },
    { id: 'vera_dust', requireItemId: 'mat_dust', requireCount: 3, rewardDesc: '清洁饮水 ×2 · 魔石碎屑 ×1', rewardItems: [{ itemId: 'clean_water', count: 2 }, { itemId: 'stone_shard', count: 1 }], attitudeDelta: 3 },
    { id: 'vera_cloth', requireItemId: 'mat_cloth', requireCount: 3, rewardDesc: '魔力结晶 ×1', rewardItems: [{ itemId: 'pure_crystal', count: 1 }], attitudeDelta: 2 },
  ];
  const pick = orders[Math.floor(engine.rng.next() * orders.length)];
  return { ...pick, completed: false };
}

/** 公告栏每天 2~3 张无名学生纸条（含以物换物与纯信息便签）；撤离期替换为霍尔集合通知 */
function buildBulletinNotes(engine: GameEngine, day: number, evac: boolean): BulletinNote[] {
  void engine;
  if (evac) {
    return [
      {
        id: `evac_note_main_${day}`,
        text: '【霍尔】今晚之前全体在宿舍楼大厅集合，路线走校园后门到南侧旧街区。粗炭笔记：先走东侧小巷，听见两声铁钟再转弯。各自背好自己的东西，天黑前别迟到。',
        kind: 'evac',
      },
      {
        id: `evac_note_liu_${day}`,
        text: '别忘了去叫一下 406 寝室的林涛，他昨晚睡在自习室里面了。他枕头底下还压着半包饼，别忘了提醒他带上。',
        kind: 'info',
      },
    ];
  }
  const pool: BulletinNote[] = [
    {
      id: 'bn_rope_water',
      text: '214 寝室：我这里多出来两捆麻绳和一小块松脂胶，想拿来换一瓶水。放在门口敲两下门就行。',
      kind: 'barter',
      costItem: 'clean_water',
      costCount: 1,
      gainItem: 'mat_tape',
      gainCount: 2,
    },
    {
      id: 'bn_needle_cloth',
      text: '三楼的女生：谁手里有多余的针线或者干净的碎布？我的外套袖子扯开了一道口子，借我用一下也行。我用魔石碎屑回谢。',
      kind: 'barter',
      costItem: 'mat_cloth',
      costCount: 2,
      gainItem: 'stone_shard',
      gainCount: 2,
    },
    {
      id: 'bn_stone_for_water',
      text: '305 寝室：灯快熄了，谁有多余的魔石碎屑？我拿包里没拆的干粮换，一块碎屑换一包粗面饼。',
      kind: 'barter',
      costItem: 'stone_shard',
      costCount: 1,
      gainItem: 'rations',
      gainCount: 1,
    },
    {
      id: 'bn_north_fog',
      text: '昨晚有人听见北面操场那边传过来动静，像有什么东西在铁皮棚子里面撞。天黑以后别再往那边跑去翻东西了。',
      kind: 'info',
    },
    {
      id: 'bn_water_queue',
      text: '水房现在改成限时放水了，早上六点到八点、下午四点到六点。别半夜去砸龙头，水压不够也接不出来。',
      kind: 'info',
    },
    {
      id: 'bn_lost_scarf',
      text: '有同学在二楼楼梯口捡到一条灰格子的围巾，放在宿管值班室的窗台上。是谁掉的自己去拿，别翻别人东西。',
      kind: 'info',
    },
  ];
  // 每日轮换取 3 条（2 交易/信息混合）
  const offset = (day - 1) % pool.length;
  const picked: BulletinNote[] = [];
  for (let i = 0; i < pool.length && picked.length < 3; i++) {
    const candidate = pool[(offset + i) % pool.length];
    if (!picked.some((p) => p.id === candidate.id)) picked.push({ ...candidate });
  }
  return picked.slice(0, 3);
}

/** 公告栏小委托交付 */
export function acceptBulletinNote(engine: GameEngine, noteId: string): boolean {
  const s = engine.store.getState();
  const note = s.npcDynamic.bulletinNotes?.find((n) => n.id === noteId);
  if (!note || note.kind !== 'barter' || note.done) return false;
  if (!note.costItem || !note.gainItem || !note.costCount || !note.gainCount) return false;
  if ((s.inventory[note.costItem] ?? 0) < note.costCount) return false;
  engine.effects.dispatch([
    { type: 'removeItem', itemId: note.costItem, count: note.costCount },
    { type: 'addItem', itemId: note.gainItem, count: note.gainCount },
  ]);
  engine.store.mutate((st) => {
    const n = st.npcDynamic.bulletinNotes?.find((x) => x.id === noteId);
    if (n) n.done = true;
  });
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

/** 大厅桌上放下多余食物与水（消耗干粮/水换少量角色态度与临别回礼） */
export function donateToHallTable(engine: GameEngine, itemId: string, count = 1): boolean {
  const s = engine.store.getState();
  if ((s.inventory[itemId] ?? 0) < count) return false;
  const effects: Effect[] = [{ type: 'removeItem', itemId, count }];
  const todayKey = `hall_donate_day_${currentDay(s)}`;
  const already = Boolean(s.player.flags[todayKey]);
  if (!already) {
    effects.push({ type: 'modifyNpcAttitude', npcId: 'lina', delta: 2, source: 'hall_donate' });
    effects.push({ type: 'modifyNpcAttitude', npcId: 'vera', delta: 2, source: 'hall_donate' });
    effects.push({ type: 'setFlag', key: todayKey, value: true });
  }
  // 回礼：同学回赠的麻绳或魔石粉
  effects.push({ type: 'addItem', itemId: count >= 2 ? 'stone_shard' : 'mat_tape', count: 1 });
  engine.effects.dispatch(effects);
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

/** 薇拉首单或轮换委托交付（完成首单永久解锁清雾药剂/魔力回复剂随身配方） */
export function completeVeraOrder(engine: GameEngine): boolean {
  const s = engine.store.getState();
  const order = s.npcDynamic.veraOrder;
  if (!order || order.completed) return false;
  if ((s.inventory[order.requireItemId] ?? 0) < order.requireCount) return false;
  const isFirst = !s.player.flags.vera_first_order_done;
  const effects: Effect[] = [
    { type: 'removeItem', itemId: order.requireItemId, count: order.requireCount },
    ...order.rewardItems.map((r) => ({ type: 'addItem', itemId: r.itemId, count: r.count }) as Effect),
    { type: 'setFlag', key: 'vera_first_order_done', value: true },
    { type: 'setFlag', key: 'vera_recipe_unlocked', value: true },
    { type: 'modifyNpcAttitude', npcId: 'vera', delta: order.attitudeDelta, source: 'vera_order' },
    { type: 'advanceTime', minutes: 10 },
  ];
  if (isFirst) {
    // 首单固定奖励：一只魔力结晶 + 两瓶蒸馏水
    effects.push({ type: 'addItem', itemId: 'pure_crystal', count: 1 });
    effects.push({ type: 'addItem', itemId: 'distilled_water', count: 1 });
  }
  engine.effects.dispatch(effects);
  engine.store.mutate((st) => {
    if (st.npcDynamic.veraOrder) st.npcDynamic.veraOrder.completed = true;
  });
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

/** 薇拉「急救净化处理」（达到朋友之上开放，冷却 2 天） */
export function veraEmergencyPurge(engine: GameEngine): boolean {
  const s = engine.store.getState();
  if (!npcAttitudeReached(engine, 'vera', 'above_friend')) return false;
  if (currentDay(s) < (s.npcDynamic.veraEmergencyCooldownUntilDay ?? 0)) return false;
  engine.effects.dispatch([
    { type: 'modifyStat', target: 'corruption', delta: -28 },
    { type: 'modifyStat', target: 'hp', delta: 12 },
    { type: 'advanceTime', minutes: 20 },
  ]);
  engine.store.mutate((st) => {
    st.npcDynamic.veraEmergencyCooldownUntilDay = currentDay(st) + 2;
  });
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

/** 霍尔老师传授术式 / 被动技巧 */
export function horlTeach(engine: GameEngine, spellId: string): boolean {
  const s = engine.store.getState();
  if (spellId === 'radiant_ward' && !s.player.flags.spell_radiant_ward) {
    engine.effects.dispatch([
      { type: 'setFlag', key: 'spell_radiant_ward', value: true },
      { type: 'advanceTime', minutes: 40 },
      { type: 'modifyStat', target: 'aether', delta: -6 },
      { type: 'modifyNpcAttitude', npcId: 'horl', delta: 2, source: 'horl_teach' },
    ]);
    autoEquipActive(engine, 'radiant_ward');
    return true;
  }
  if (spellId === 'dispel_pulse' && !s.player.flags.spell_dispel_pulse && !s.player.flags.spell_dispels_pulse) {
    // 驱雾震荡需先了解散魔阵纹（教室讲义或实战考核后即可学）
    engine.effects.dispatch([
      { type: 'setFlag', key: 'spell_dispel_pulse', value: true },
      { type: 'advanceTime', minutes: 50 },
      { type: 'modifyStat', target: 'aether', delta: -8 },
      { type: 'modifyNpcAttitude', npcId: 'horl', delta: 2, source: 'horl_teach' },
    ]);
    autoEquipActive(engine, 'dispel_pulse');
    return true;
  }
  if (spellId === 'silent_step' && !s.player.flags.passive_silent_step) {
    engine.effects.dispatch([
      { type: 'setFlag', key: 'passive_silent_step', value: true },
      { type: 'advanceTime', minutes: 40 },
      { type: 'modifyNpcAttitude', npcId: 'horl', delta: 2, source: 'horl_teach' },
    ]);
    engine.store.mutate((st) => { st.archetypeSlots.passive = 'silent_step'; });
    return true;
  }
  if (spellId === 'field_salvage' && !s.player.flags.passive_field_salvage) {
    engine.effects.dispatch([
      { type: 'setFlag', key: 'passive_field_salvage', value: true },
      { type: 'advanceTime', minutes: 40 },
      { type: 'modifyNpcAttitude', npcId: 'horl', delta: 1, source: 'horl_teach' },
    ]);
    engine.store.mutate((st) => { st.archetypeSlots.passive = 'field_salvage'; });
    return true;
  }
  return false;
}

function autoEquipActive(engine: GameEngine, spellId: string): void {
  engine.store.mutate((st) => {
    if (!st.archetypeSlots.actives) st.archetypeSlots.actives = ['micro_bolt', ''];
    if (!st.archetypeSlots.actives.includes(spellId)) {
      const emptyIdx = st.archetypeSlots.actives.findIndex((x) => !x);
      st.archetypeSlots.actives[emptyIdx === -1 ? 1 : emptyIdx] = spellId;
    }
  });
}

/** 霍尔实战考核：无死亡惩罚的单卡战斗 */
export function startHorlTrial(engine: GameEngine): boolean {
  const s = engine.store.getState();
  if (s.combat) return false;
  engine.store.mutate((st) => {
    st.player.flags.horl_trial_active = true;
    st.player.flags.horl_trial_hp_backup = st.stats.hp ?? 100;
  });
  engine.combat.start('feral_dog', 0, { distance: 'far' });
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

export function onHorlTrialEnded(engine: GameEngine, result: 'victory' | 'retreat' | 'defeat'): void {
  const s = engine.store.getState();
  if (!s.player.flags.horl_trial_active) return;
  const backup = Number(s.player.flags.horl_trial_hp_backup ?? 100);
  engine.store.mutate((st) => {
    st.player.flags.horl_trial_active = false;
    if (result !== 'victory' && typeof backup === 'number') {
      st.stats.hp = Math.max(st.stats.hp, backup);
    }
  });
  if (result === 'victory') {
    engine.store.mutate((st) => {
      st.npcDynamic.hallTrialPassed = true;
      st.player.flags.hall_trial_passed = true;
      // 通过实战考核可直接理解驱雾震荡发力诀窍
      st.player.flags.spell_dispel_pulse = true;
    });
    engine.effects.dispatch([
      { type: 'modifyNpcAttitude', npcId: 'horl', delta: 3, source: 'horl_trial' },
      { type: 'addItem', itemId: 'stone_shard', count: 2 },
    ]);
  }
  engine.bus.emit('NPC_ECO_CHANGED', {});
}

/** 图鉴：魔物遭遇记录 */
export function recordEnemyEncounter(engine: GameEngine, enemyId: string, defeat = false): void {
  engine.store.mutate((st) => {
    const entry = st.enemyAnalysis[enemyId] ?? { enemyId, encounters: 0, defeats: 0, clueCount: 0 };
    entry.encounters += 1;
    if (defeat) entry.defeats += 1;
    st.enemyAnalysis[enemyId] = entry;
  });
}

/** 图鉴：魔物观察线索（空白观察手记额外 +1） */
export function recordEnemyClue(engine: GameEngine, enemyId: string, amount = 1): void {
  const s = engine.store.getState();
  const bonus = (s.inventory.observation_notes ?? 0) > 0 ? 1 : 0;
  engine.store.mutate((st) => {
    const entry = st.enemyAnalysis[enemyId] ?? { enemyId, encounters: 0, defeats: 0, clueCount: 0 };
    entry.clueCount += amount + bonus;
    st.enemyAnalysis[enemyId] = entry;
  });
}

/** 解析度 0~3：0 未识 / 1 初步 / 2 摸透 / 3 完全解析 */
export function analysisLevel(entry: { encounters: number; defeats: number; clueCount: number } | undefined): 0 | 1 | 2 | 3 {
  if (!entry) return 0;
  const score = entry.encounters + entry.defeats * 2 + entry.clueCount;
  if (score >= 8) return 3;
  if (score >= 4) return 2;
  if (score >= 2) return 1;
  return 0;
}

export function analysisProgress(entry: { encounters: number; defeats: number; clueCount: number } | undefined): number {
  if (!entry) return 0;
  return Math.min(8, entry.encounters + entry.defeats * 2 + entry.clueCount);
}

export function analysisDamageMultiplier(engine: GameEngine, enemyId: string): number {
  const entry = engine.store.getState().enemyAnalysis[enemyId];
  return analysisLevel(entry) >= 3 ? 1.12 : 1.0;
}

/** 残页获取 */
export function grantLoreFragment(engine: GameEngine, fragmentId: string): void {
  engine.store.mutate((st) => {
    if (!st.loreFragments.includes(fragmentId)) st.loreFragments.push(fragmentId);
    for (const set of LORE_FRAGMENT_SETS) {
      if (!set.fragmentIds.every((f) => st.loreFragments.includes(f))) continue;
      st.player.flags[`lore_${set.setId}_ready`] = true;
    }
  });
  engine.bus.emit('LORE_FRAGMENT_GAINED', { fragmentId });
}

export function loreSetStatus(engine: GameEngine): Array<{ setId: string; have: number; total: number; ready: boolean }> {
  const s = engine.store.getState();
  return LORE_FRAGMENT_SETS.map((set) => {
    const have = set.fragmentIds.filter((f) => s.loreFragments.includes(f)).length;
    return { setId: set.setId, have, total: set.fragmentIds.length, ready: Boolean(s.player.flags[`lore_${set.setId}_ready`]) };
  });
}

/** 打开待领的寄件包裹：随机物资或灾变残页 */
export function openOldParcel(engine: GameEngine): boolean {
  const s = engine.store.getState();
  if ((s.inventory.parcel_old ?? 0) <= 0) return false;
  const roll = engine.rng.next();
  const effects: Effect[] = [{ type: 'removeItem', itemId: 'parcel_old', count: 1 }];
  let fragmentToGrant: string | null = null;
  if (roll < 0.25) {
    fragmentToGrant = (['frag_parcel_1', 'frag_tower_1', 'frag_patrol_1'] as const)[Math.floor(engine.rng.next() * 3)];
    effects.push({ type: 'addItem', itemId: 'mat_paper', count: 2 });
  } else if (roll < 0.45) {
    effects.push({ type: 'addItem', itemId: 'item_wrapped_dress_box', count: 1 });
  } else if (roll < 0.72) {
    effects.push({ type: 'addItem', itemId: 'rations', count: 1 });
    effects.push({ type: 'addItem', itemId: 'mat_cloth', count: 2 });
  } else {
    effects.push({ type: 'addItem', itemId: 'mat_tape', count: 2 });
    effects.push({ type: 'addItem', itemId: 'stone_shard', count: 1 });
  }
  engine.effects.dispatch(effects);
  if (fragmentToGrant) grantLoreFragment(engine, fragmentToGrant);
  engine.bus.emit('NPC_ECO_CHANGED', {});
  return true;
}

export function regionModifier(engine: GameEngine, regionId: string): RegionDayModifier {
  return engine.store.getState().npcDynamic.hallScoutingByRegion?.[regionId] ?? 'normal';
}

export { HORL_MODIFIER_LABEL };
export type { GameState };
