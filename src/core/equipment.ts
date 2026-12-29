import type { ContentRegistry } from './Registry';
import type { ClothingProfile, EquipSlot, EquippedItemState, EquipmentStats, GameState, ItemDef, ItemRarity, ThermalBodyArea } from './types';
import { getEffectiveBagStacks, getEffectiveInventoryStacks, inventoryUsedSlots } from './itemStacks';
import { roundTo } from './numeric';
import { getPartyCorruptionGrowthDelta, getPartyCorruptionImpactDelta } from './party';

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
  if ((state.questItems?.[itemId] ?? 0) > 0) return true;
  if ((state.storage?.[itemId] ?? 0) > 0) return true;
  for (const stacks of Object.values(state.partyPockets ?? {})) {
    if (stacks.some((st) => st.itemId === itemId && st.count > 0)) return true;
  }
  for (const entry of Object.values(state.equipment ?? {})) {
    if (entry?.itemId === itemId) return true;
  }
  return false;
}

export function getEquippedSlotItem(state: GameState, slot: EquipSlot): EquippedItemState | undefined {
  return state.equipment?.[slot];
}

export interface ClothingProtection {
  coverage: number;
  insulation: number;
  missingAreas: ThermalBodyArea[];
  sufficient: boolean;
}

const CLOTHING_AREAS: ReadonlyArray<{ area: ThermalBodyArea; weight: number }> = [
  { area: 'torso', weight: 0.45 },
  { area: 'legs', weight: 0.45 },
  { area: 'feet', weight: 0.1 },
];

const DEFAULT_CLOTHING: Partial<Record<EquipSlot, ClothingProfile>> = {
  top: { covers: ['torso'], insulation: 0.4 },
  bottom: { covers: ['legs'], insulation: 0.4 },
  shoes: { covers: ['feet'], insulation: 0.2 },
  outerwear: { covers: ['torso'], insulation: 0.35 },
};

/** 只计算实际穿着；遮蔽按部位去重，破损只削弱保暖，不让衣物凭空消失。 */
export function getClothingProtection(reg: ContentRegistry, state: GameState): ClothingProtection {
  const covered = new Set<ThermalBodyArea>();
  let insulation = 0;
  for (const slot of EQUIP_SLOTS) {
    const entry = state.equipment[slot];
    if (!entry) continue;
    const item = reg.items.tryGet(entry.itemId);
    if (!item || item.slot !== slot) continue;
    const profile = item.clothing ?? DEFAULT_CLOTHING[slot];
    if (!profile) continue;
    for (const area of profile.covers) covered.add(area);
    const condition = entry.maxDurability > 0
      ? Math.max(0, Math.min(1, entry.durability / entry.maxDurability)) : 1;
    insulation += profile.insulation * (0.65 + 0.35 * condition);
  }
  const missingAreas = CLOTHING_AREAS.filter(({ area }) => !covered.has(area)).map(({ area }) => area);
  const coverage = CLOTHING_AREAS.reduce((sum, { area, weight }) => sum + (covered.has(area) ? weight : 0), 0);
  return { coverage, insulation, missingAreas, sufficient: missingAreas.length === 0 };
}

/** 汇总全部已穿戴装备的某项数值加成（破损装备按有效属性结算） */
export function getEquipmentStatTotal(
  reg: ContentRegistry,
  state: GameState,
  key: keyof EquipmentStats,
): number {
  let total = 0;
  for (const slot of EQUIP_SLOTS) {
    const entry = state.equipment?.[slot];
    if (!entry) continue;
    const item = reg.items.tryGet(entry.itemId);
    const stats = getEffectiveEquipStats(item, entry);
    const value = stats[key];
    if (typeof value === 'number' && Number.isFinite(value)) total += value;
  }
  return total;
}

/** 污染增长倍率（默认 1；装备修正为 -0.5 时返回 0.5；叠加昏迷队友「额外消耗」） */
export function getCorruptionGrowthMultiplier(reg: ContentRegistry, state: GameState): number {
  return Math.max(0, 1 + getEquipmentStatTotal(reg, state, 'corruptionGrowthModifier') + getPartyCorruptionGrowthDelta(state));
}

/** 污染负面影响倍率（默认 1；装备修正为 -0.8 时返回 0.2；叠加昏迷队友「额外消耗」） */
export function getCorruptionImpactMultiplier(reg: ContentRegistry, state: GameState): number {
  return Math.max(0, 1 + getEquipmentStatTotal(reg, state, 'corruptionImpactModifier') + getPartyCorruptionImpactDelta(state));
}

/** 用于负面污染判定的有效污染值（受污染影响修正缩放） */
export function getEffectiveCorruptionForPenalty(reg: ContentRegistry, state: GameState): number {
  return Math.max(0, (state.stats.corruption ?? 0) * getCorruptionImpactMultiplier(reg, state));
}

/** 装备提供的每分钟魔力自然恢复附加值 */
export function getManaRegenPerMinute(reg: ContentRegistry, state: GameState): number {
  return Math.max(0, getEquipmentStatTotal(reg, state, 'manaRegenPerMinute'));
}

/** 隐藏幸运值：基础 luck 属性 + 装备/饰品幸运加成 */
export function getPlayerLuck(reg: ContentRegistry, state: GameState): number {
  const base = state.stats.luck ?? 0;
  return base + getEquipmentStatTotal(reg, state, 'luck');
}
