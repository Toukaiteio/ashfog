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
