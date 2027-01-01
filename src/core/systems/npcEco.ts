import type { GameEngine } from '../GameEngine';
import type { Effect, GameState } from '../types';
import type { BulletinNote } from './config';
import { LINA_DEMAND_POOL, LINA_OFFER_POOL, LORE_FRAGMENT_SETS } from './config';

export function currentDay(s: GameState): number {
  return Math.floor(s.time / 1440) + 1;
}

/** 换日/进入大厅时刷新动态生态（随身记录，不绑家具） */
export function refreshNpcDynamic(engine: GameEngine): void {
  const s = engine.store.getState();
  const day = currentDay(s);
  const dyn = s.npcDynamic;
  const needBulletin = (dyn.bulletinDay ?? 0) !== day || !dyn.bulletinNotes;
  const needOffers = dyn.lastRefreshDay !== day || dyn.linaOfferIds.length === 0;
  const needLina = (dyn.linaNextDemandDay ?? 0) <= day || dyn.linaDemandIds.length === 0;
  if (!needBulletin && !needOffers && !needLina) return;

  engine.store.mutate((st) => {
    if (needBulletin) {
      st.npcDynamic.bulletinDay = day;
      st.npcDynamic.bulletinNotes = buildBulletinNotes(day);
    }
    // 单独刷新公告时，不重掷商店。
    if (!needOffers && !needLina) return;
    st.npcDynamic.lastRefreshDay = day;
    if (needLina) {
      const demandCount = 1 + Math.floor(engine.rng.next() * 2);
      const demand = new Set<string>();
      while (demand.size < demandCount) {
        demand.add(LINA_DEMAND_POOL[Math.floor(engine.rng.next() * LINA_DEMAND_POOL.length)]);
      }
      st.npcDynamic.linaDemandIds = [...demand];
      // 1~2 天后再次刷新急需
      st.npcDynamic.linaNextDemandDay = day + 1 + (engine.rng.next() < 0.5 ? 0 : 1);
    }
    if (needOffers) {
      const offerCount = 4 + Math.floor(engine.rng.next() * 3);
      const offers = new Set<string>();
      while (offers.size < offerCount) {
        offers.add(LINA_OFFER_POOL[Math.floor(engine.rng.next() * LINA_OFFER_POOL.length)]);
      }
      st.npcDynamic.linaOfferIds = [...offers];
    }
  });
}

/** 公告栏每天轮换学生纸条，交换和信息不受旧撤离阶段影响。 */
function buildBulletinNotes(day: number): BulletinNote[] {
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

/** 残页获取 */
export function grantLoreFragment(engine: GameEngine, fragmentId: string): void {
  engine.store.mutate((st) => {
    if (!st.loreFragments.includes(fragmentId)) st.loreFragments.push(fragmentId);
    st.player.flags[fragmentId] = true;
    for (const set of LORE_FRAGMENT_SETS) {
      if (!set.fragmentIds.every((f) => st.loreFragments.includes(f))) continue;
      st.player.flags[`lore_${set.setId}_ready`] = true;
    }
  });
  engine.bus.emit('LORE_FRAGMENT_GAINED', { fragmentId });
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
