import type { ContentRegistry } from './Registry';
import type { EquipSlot, EquippedItemState, EquipmentStats, GameState, ItemDef, ItemRarity } from './types';
import { getEffectiveBagStacks, getEffectiveInventoryStacks, inventoryUsedSlots } from './itemStacks';
import { roundTo } from './numeric';

/** 7 个装备槽位（顺序固定，供 UI 网格与校验共用） */
export const EQUIP_SLOTS: readonly EquipSlot[] = ['hand', 'backpack', 'outerwear', 'top', 'bottom', 'shoes', 'accessory'];

/** 稀有度四档（由低到高）与扁平 1px 边框色（严禁发光/渐变） */
export const RARITY_ORDER: readonly ItemRarity[] = ['common', 'practical', 'rare', 'unique'];

export const RARITY_COLORS: Record<ItemRarity, string> = {
  common: '#8a929a',
  practical: '#5e8b8a',
  rare: '#b59a6a',
  unique: '#e6e2d8',
};

export const RARITY_LABEL_KEYS: Record<ItemRarity, string> = {
  common: 'equipment.rarity.common',
  practical: 'equipment.rarity.practical',
  rare: 'equipment.rarity.rare',
  unique: 'equipment.rarity.unique',
};

/** 破损阈值：耐久 ≤ 25% 上限视为破损（防御减半、抗雾蚀失效） */
export const BROKEN_DURABILITY_RATIO = 0.25;

export const NOAH_BAG_ITEM_ID = 'equip_noah_bag';
export const NOAH_BAG_SLOTS = 6;
export const NOAH_BAG_REDUCTION = 0.8;
export const NOAH_BAG_TRANSFORMED_REDUCTION = 0.15;
export const NOAH_BAG_STARTER_LOOT: Record<string, number> = { rations: 2, moss_water: 2, ember_stone: 1 };

export const MAIN_PACK_SLOTS = 8;

/** 开局默认穿在身上的 4 件校服（common，耐久 100/100） */
export const DEFAULT_UNIFORM: ReadonlyArray<{ slot: EquipSlot; itemId: string }> = [
  { slot: 'outerwear', itemId: 'equip_uniform_coat' },
  { slot: 'top', itemId: 'equip_uniform_shirt' },
  { slot: 'bottom', itemId: 'equip_uniform_pants' },
  { slot: 'shoes', itemId: 'equip_uniform_shoes' },
];

export function createDefaultEquipment(): Partial<Record<EquipSlot, EquippedItemState>> {
  const equipment: Partial<Record<EquipSlot, EquippedItemState>> = {};
  for (const { slot, itemId } of DEFAULT_UNIFORM) {
    equipment[slot] = { itemId, durability: 100, maxDurability: 100 };
  }
  return equipment;
}

export function isEquippedBroken(entry: EquippedItemState): boolean {
  if (entry.maxDurability <= 0) return false;
  return entry.durability <= entry.maxDurability * BROKEN_DURABILITY_RATIO;
}

/** 破损后：防御降半（向下取整），抗雾蚀失效（0），其余不变 */
export function getEffectiveEquipStats(item: ItemDef | undefined, entry: EquippedItemState): EquipmentStats {
  const stats = item?.stats ?? {};
  if (!isEquippedBroken(entry)) return stats;
  return {
    ...stats,
    defense: stats.defense !== undefined ? Math.floor(stats.defense / 2) : undefined,
    antiCorruptionRate: 0,
  };
}

/** 诺亚永久离场（奶糖决裂 / 放弃救人 / 后续 noah_permanently_gone 等标记）→ 诺亚的包原地蜕变为普通提包 */
export function isNoahBagTransformed(state: GameState): boolean {
  const pFlags = state.player?.flags ?? {};
  const wFlags = state.flags ?? {};
  if (pFlags.noah_permanently_removed === true || pFlags.noah_permanently_gone === true) return true;
  if (wFlags.noah_permanently_removed === true || wFlags.noah_permanently_gone === true) return true;
  const noah = state.npcs?.noah;
  return !!(noah?.permanentlyRemoved || noah?.status === 'dead');
}

export function getNoahBagReduction(state: GameState): number {
  return roundTo(isNoahBagTransformed(state) ? NOAH_BAG_TRANSFORMED_REDUCTION : NOAH_BAG_REDUCTION, 2);
}

export function getNoahBagSlots(): number {
  return NOAH_BAG_SLOTS;
}

export function getItemDisplayRarity(itemId: string, state: GameState, item: ItemDef): ItemRarity {
  if (itemId === NOAH_BAG_ITEM_ID && isNoahBagTransformed(state)) return 'common';
  return item.rarity;
}

export function getItemDisplayName(reg: ContentRegistry, state: GameState, itemId: string): string {
  const item = reg.items.tryGet(itemId);
  if (!item) return itemId;
  if (itemId === NOAH_BAG_ITEM_ID && isNoahBagTransformed(state)) {
    return reg.t('equipment.items.noah_bag_transformed.name');
  }
  return reg.t(item.nameKey);
}

export function getItemDisplayDesc(reg: ContentRegistry, state: GameState, itemId: string): string {
  const item = reg.items.tryGet(itemId);
  if (!item) return '';
  if (itemId === NOAH_BAG_ITEM_ID && isNoahBagTransformed(state)) {
    return reg.t('equipment.items.noah_bag_transformed.desc');
  }
  return reg.t(item.descKey);
}

/** 包内已占用格数（非空堆叠格数，含同物品拆分出的多个独立格，0~6） */
export function bagContentsUsed(state: GameState): number {
  return getEffectiveBagStacks(state).length;
}

export function isNoahBagEquipped(state: GameState): boolean {
  return state.equipment?.backpack?.itemId === NOAH_BAG_ITEM_ID;
}

/** 主随身背包已占格数：未装备的诺亚的包按 max(1, 包内格数 N) 计格，同物品拆分格分别计格 */
export function mainPackUsedSlots(state: GameState): number {
  return inventoryUsedSlots(getEffectiveInventoryStacks(state), getEffectiveBagStacks(state).length);
}

/** 主背包剩余空格数（按 8 格上限、计入未装备包的虚化占位） */
export function mainPackFreeSlots(state: GameState): number {
  return Math.max(0, MAIN_PACK_SLOTS - mainPackUsedSlots(state));
}

/** 当前总负重：主背包物品 100% + 包内物品（装备态按减重率折算，未装备/未携带按 100%） */
export function computeTotalLoad(reg: ContentRegistry, state: GameState): number {
  const base = reg.stats.tryGet('load')?.initial ?? 0;
  let total = base;
  for (const [id, n] of Object.entries(state.inventory ?? {})) {
    if (n <= 0) continue;
    const item = reg.items.tryGet(id);
    total += (item?.weight ?? 0) * n;
  }
  const bagCarried = isNoahBagEquipped(state) || (state.inventory?.[NOAH_BAG_ITEM_ID] ?? 0) > 0;
  if (bagCarried) {
    const reduction = isNoahBagEquipped(state) ? getNoahBagReduction(state) : 0;
    // 减重率来自十进制配置，先收敛因子，避免 1 - 0.8 的二进制尾数进入总负重。
    const factor = roundTo(1 - reduction, 4);
    for (const [id, n] of Object.entries(state.bagContents ?? {})) {
      if (n <= 0) continue;
      const item = reg.items.tryGet(id);
      total += roundTo((item?.weight ?? 0) * n * factor, 4);
    }
  }
  const rounded = roundTo(total, 1);
  const stat = reg.stats.tryGet('load');
  const min = stat?.min ?? 0;
  const max = stat?.max ?? Infinity;
  return Math.max(min, Math.min(max, rounded));
}

/** 某物品是否存在任意位置（装备槽 / 主背包 / 储物箱） */
export function ownsItemAnywhere(state: GameState, itemId: string): boolean {
  if ((state.inventory?.[itemId] ?? 0) > 0) return true;
  if ((state.storage?.[itemId] ?? 0) > 0) return true;
  for (const entry of Object.values(state.equipment ?? {})) {
    if (entry?.itemId === itemId) return true;
  }
  return false;
}

export function getEquippedSlotItem(state: GameState, slot: EquipSlot): EquippedItemState | undefined {
  return state.equipment?.[slot];
}
