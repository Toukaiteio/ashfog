import type { GameState } from './types';
import {
  CONTAINER_CAPACITY,
  getEffectiveStorageSlots,
  storagePositionsFromSlots,
} from './itemStacks';

/** 宿舍储物箱固定 40 格 */
export const STORAGE_SLOTS = CONTAINER_CAPACITY.storage;

export interface StorageSlotOccupant {
  itemId: string;
  count: number;
}

/**
 * 解析储物箱 40 格布局：
 * - 优先使用归一化后的 storageSlots（支持同物品多格拆分与跨容器精确落位）；
 * - 旧存档缺少 storageSlots 时按 storage + storagePositions 推导，绝不按物品名自动排序。
 */
export function getStorageSlots(state: GameState): Array<StorageSlotOccupant | null> {
  return getEffectiveStorageSlots(state).map((st) =>
    st && st.count > 0 ? { itemId: st.itemId, count: st.count } : null,
  );
}

/** 规范化后的储物箱位置表（每件物品首堆叠的位置，供旧存档与 UI 兼容） */
export function getStoragePositionMap(state: GameState): Record<string, number> {
  return storagePositionsFromSlots(getEffectiveStorageSlots(state));
}

export function storageOccupiedCount(state: GameState): number {
  return getEffectiveStorageSlots(state).filter(Boolean).length;
}
