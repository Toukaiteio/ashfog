/** 背包槽位上限（PC 左栏与移动端抽屉共用，保证两端容量显示一致） */
export const PACK_SLOTS = 8;

/** 已占用槽位数：每种物品占 1 格（按堆叠显示） */
export function occupiedPackSlots(inventory: Record<string, number>): number {
  return Object.values(inventory).filter((n) => n > 0).length;
}
