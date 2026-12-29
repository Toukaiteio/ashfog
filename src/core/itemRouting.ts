import type { ContentRegistry } from './Registry';
import type { GameState, ItemDef, ItemStack } from './types';
import {
  CONTAINER_CAPACITY,
  bagUsedSlots,
  getEffectiveBagStacks,
  getEffectiveInventoryStacks,
  inventoryUsedSlots,
  isBagEquippedIn,
  normalizeContainerLayouts,
} from './itemStacks';

/** 虽标为 quest 类别但带有通用战斗/探索用途的物品（不得进入纯任务物品隐藏容器） */
const GENERAL_USE_QUEST_ITEM_IDS = new Set([
  'brass_whistle',
  'observation_notes',
]);

/** 判定物品是否为「仅用于任务、无任何通用用途」的纯任务物品 */
export function isPureQuestItem(item: ItemDef | undefined): boolean {
  if (!item) return false;
  if (item.category !== 'quest') return false;
  if (GENERAL_USE_QUEST_ITEM_IDS.has(item.id)) return false;
  if (item.useEffects && item.useEffects.length > 0) return false;
  if (item.slot) return false;
  if (item.giftConfig) return false;
  const tags = item.tags ?? [];
  if (tags.includes('giftable') || tags.includes('general_use')) return false;
  return true;
}

/** 判定某物品当前在「主背包 + 纯任务物品容器」中的总持有数 */
export function getAccessibleItemCount(state: GameState, itemId: string): number {
  return (state.inventory?.[itemId] ?? 0) + (state.questItems?.[itemId] ?? 0);
}

/** 将计数表与堆叠列表立即同步，确保连续 addItem 时容量判定精确 */
function syncContainers(state: GameState): void {
  const norm = normalizeContainerLayouts(state);
  state.inventoryStacks = norm.inventoryStacks;
  state.bagStacks = norm.bagStacks;
  state.storageSlots = norm.storageSlots;
  state.storagePositions = norm.storagePositions;
}

function appendPendingLoot(state: GameState, itemId: string, count: number): void {
  if (count <= 0) return;
  if (!Array.isArray(state.pendingLoot)) state.pendingLoot = [];
  const existing = state.pendingLoot.find((st) => st.itemId === itemId);
  if (existing) existing.count += count;
  else state.pendingLoot.push({ itemId, count });
}

export interface AddItemRoutingResult {
  addedCount: number;
  addedToQuest: boolean;
  overflow: ItemStack[];
}

/**
 * 向玩家容器添加物品（原地修改 state）：
 * 1. 纯任务物品（无通用用途）→ 隐藏无限容器 questItems；
 * 2. 普通物品优先堆叠进主背包同名格 → 再堆叠进已装备诺亚的包同名格；
 * 3. 仍有剩余时优先放入主背包空位 → 再放入已装备诺亚的包空位；
 * 4. 全部容器已满时写入 pendingLoot，等待玩家在替换弹窗中决定保留/替换/丢弃。
 */
export function addItemWithRouting(
  reg: ContentRegistry,
  state: GameState,
  itemId: string,
  count: number,
): AddItemRoutingResult {
  if (!(count > 0)) return { addedCount: 0, addedToQuest: false, overflow: [] };
  const itemDef = reg.items.tryGet(itemId);
  const maxStack = itemDef?.maxStack ?? 999;

  if (isPureQuestItem(itemDef)) {
    if (!state.questItems) state.questItems = {};
    const cur = state.questItems[itemId] ?? 0;
    const next = Math.min(maxStack, cur + count);
    const added = Math.max(0, next - cur);
    if (next > 0) state.questItems[itemId] = next;
    return { addedCount: added, addedToQuest: true, overflow: [] };
  }

  syncContainers(state);
  const invCur = state.inventory[itemId] ?? 0;
  const bagCur = state.bagContents[itemId] ?? 0;
  let totalCapLeft = Math.max(0, maxStack - (invCur + bagCur));
  let remaining = Math.min(count, totalCapLeft);
  if (remaining <= 0) return { addedCount: 0, addedToQuest: false, overflow: [] };

  let addedCount = 0;
  const bagEquipped = isBagEquippedIn(state);

  // 1) 优先堆叠到主背包已有同名堆叠
  if (invCur > 0 && remaining > 0) {
    state.inventory[itemId] = invCur + remaining;
    addedCount += remaining;
    remaining = 0;
    syncContainers(state);
  }

  // 2) 其次堆叠到已装备诺亚的包已有同名堆叠
  if (remaining > 0 && bagEquipped && bagCur > 0) {
    state.bagContents[itemId] = bagCur + remaining;
    addedCount += remaining;
    remaining = 0;
    syncContainers(state);
  }

  // 3) 放入主背包空位
  if (remaining > 0) {
    const invUsed = inventoryUsedSlots(
      getEffectiveInventoryStacks(state),
      getEffectiveBagStacks(state).length,
    );
    if (invUsed < CONTAINER_CAPACITY.inventory) {
      state.inventory[itemId] = (state.inventory[itemId] ?? 0) + remaining;
      addedCount += remaining;
      remaining = 0;
      syncContainers(state);
    }
  }

  // 4) 放入已装备诺亚的包空位
  if (remaining > 0 && bagEquipped) {
    const bagUsed = bagUsedSlots(getEffectiveBagStacks(state));
    if (bagUsed < CONTAINER_CAPACITY.bag) {
      state.bagContents[itemId] = (state.bagContents[itemId] ?? 0) + remaining;
      addedCount += remaining;
      remaining = 0;
      syncContainers(state);
    }
  }

  // 5) 所有随身容器均已满 → 进入 pendingLoot 溢出队列，交由玩家保留/替换
  const overflow: ItemStack[] = [];
  if (remaining > 0) {
    appendPendingLoot(state, itemId, remaining);
    overflow.push({ itemId, count: remaining });
  }

  return { addedCount, addedToQuest: false, overflow };
}

/** 从 pendingLoot 取出物品放入主背包或已装备的诺亚的包；若目标满且指定了 swapItemId 则整堆互换 */
export function takePendingLootItem(
  state: GameState,
  itemId: string,
  to: 'inventory' | 'bag',
  swapItemId?: string,
): boolean {
  if (!Array.isArray(state.pendingLoot) || state.pendingLoot.length === 0) return false;
  const idx = state.pendingLoot.findIndex((st) => st.itemId === itemId);
  if (idx < 0) return false;
  const bagEquipped = isBagEquippedIn(state);
  if (to === 'bag' && !bagEquipped) return false;

  syncContainers(state);
  const pending = state.pendingLoot[idx];
  const targetMap = to === 'inventory' ? state.inventory : state.bagContents;
  const hasSameStack = (targetMap[itemId] ?? 0) > 0;
  const invUsed = inventoryUsedSlots(
    getEffectiveInventoryStacks(state),
    getEffectiveBagStacks(state).length,
  );
  const bagUsed = bagUsedSlots(getEffectiveBagStacks(state));
  const hasFreeSlot =
    to === 'inventory'
      ? invUsed < CONTAINER_CAPACITY.inventory
      : bagUsed < CONTAINER_CAPACITY.bag;

  if (hasSameStack || hasFreeSlot) {
    targetMap[itemId] = (targetMap[itemId] ?? 0) + pending.count;
    state.pendingLoot.splice(idx, 1);
    syncContainers(state);
    return true;
  }

  if (!swapItemId || swapItemId === 'equip_noah_bag') return false;
  const swapCount = targetMap[swapItemId] ?? 0;
  if (swapCount <= 0) return false;

  delete targetMap[swapItemId];
  targetMap[itemId] = (targetMap[itemId] ?? 0) + pending.count;
  state.pendingLoot[idx] = { itemId: swapItemId, count: swapCount };
  syncContainers(state);
  return true;
}

/** 丢弃 pendingLoot 中的单个物品或全部剩余物品 */
export function discardPendingLoot(state: GameState, itemId?: string): boolean {
  if (!Array.isArray(state.pendingLoot) || state.pendingLoot.length === 0) return false;
  if (!itemId) {
    state.pendingLoot = [];
    return true;
  }
  const before = state.pendingLoot.length;
  state.pendingLoot = state.pendingLoot.filter((st) => st.itemId !== itemId);
  return state.pendingLoot.length !== before;
}
