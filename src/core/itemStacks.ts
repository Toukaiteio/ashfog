import type { GameState, ItemStack } from './types';

export const CONTAINER_CAPACITY = {
  inventory: 8,
  bag: 6,
  storage: 40,
} as const;

export const NOAH_BAG_STACK_ID = 'equip_noah_bag';

/** 计数表聚合为堆叠布局（新物品首次出现时按 itemId 排序，保持既有展示顺序） */
export function stacksFromCountsSorted(counts: Record<string, number> | undefined): ItemStack[] {
  return Object.entries(counts ?? {})
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([itemId, count]) => ({ itemId, count }));
}

export function aggregateStacks(stacks: ReadonlyArray<ItemStack | null | undefined>): Record<string, number> {
  const map: Record<string, number> = {};
  for (const st of stacks) {
    if (!st || st.count <= 0) continue;
    map[st.itemId] = (map[st.itemId] ?? 0) + st.count;
  }
  return map;
}

export function storagePositionsFromSlots(
  slots: ReadonlyArray<ItemStack | null | undefined>,
): Record<string, number> {
  const out: Record<string, number> = {};
  slots.forEach((st, idx) => {
    if (st && st.count > 0 && out[st.itemId] === undefined) out[st.itemId] = idx;
  });
  return out;
}

/** 将已有堆叠列表与计数表对账：保留拆分出来的多格与顺序，物品增减时局部修补 */
function reconcileListStacks(
  existing: ReadonlyArray<ItemStack> | undefined,
  counts: Record<string, number> | undefined,
): ItemStack[] {
  const mapCounts: Record<string, number> = {};
  for (const [itemId, count] of Object.entries(counts ?? {})) {
    if (count > 0) mapCounts[itemId] = (mapCounts[itemId] ?? 0) + count;
  }
  if (!Array.isArray(existing)) {
    return Object.entries(mapCounts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([itemId, count]) => ({ itemId, count }));
  }

  const remaining: Record<string, number> = { ...mapCounts };
  const out: ItemStack[] = [];
  const firstByIdx: Record<string, number> = {};
  for (const raw of existing) {
    if (!raw || raw.count <= 0) continue;
    const rem = remaining[raw.itemId] ?? 0;
    if (rem <= 0) continue;
    const take = Math.min(raw.count, rem);
    if (take <= 0) continue;
    out.push({ itemId: raw.itemId, count: take });
    remaining[raw.itemId] = rem - take;
    if (firstByIdx[raw.itemId] === undefined) firstByIdx[raw.itemId] = out.length - 1;
  }
  for (const [itemId, rem] of Object.entries(remaining)) {
    if (rem <= 0) continue;
    const first = firstByIdx[itemId];
    if (first !== undefined) {
      out[first].count += rem;
      remaining[itemId] = 0;
    }
  }
  for (const [itemId, rem] of Object.entries(remaining).sort(([a], [b]) => a.localeCompare(b))) {
    if (rem > 0) out.push({ itemId, count: rem });
  }
  return out;
}

/** 旧格式（仅有 storage + storagePositions）推导 40 格布局，语义与原 getStorageSlots 一致 */
function buildStorageSlotsFromCounts(
  counts: Record<string, number> | undefined,
  positions: Record<string, number> | undefined,
): Array<ItemStack | null> {
  const slots: Array<ItemStack | null> = new Array(CONTAINER_CAPACITY.storage).fill(null);
  const unplaced: ItemStack[] = [];
  for (const [itemId, count] of Object.entries(counts ?? {})) {
    if (!(count > 0)) continue;
    const pos = positions?.[itemId];
    if (pos !== undefined && Number.isInteger(pos) && pos >= 0 && pos < CONTAINER_CAPACITY.storage && !slots[pos]) {
      slots[pos] = { itemId, count };
    } else {
      unplaced.push({ itemId, count });
    }
  }
  let cursor = 0;
  for (const st of unplaced) {
    while (cursor < CONTAINER_CAPACITY.storage && slots[cursor]) cursor++;
    if (cursor < CONTAINER_CAPACITY.storage) {
      slots[cursor] = st;
      cursor++;
    }
  }
  return slots;
}

function reconcileStorageSlots(
  existing: ReadonlyArray<ItemStack | null> | undefined,
  counts: Record<string, number> | undefined,
  positions: Record<string, number> | undefined,
): Array<ItemStack | null> {
  if (!Array.isArray(existing) || existing.length !== CONTAINER_CAPACITY.storage) {
    return buildStorageSlotsFromCounts(counts, positions);
  }
  const slots: Array<ItemStack | null> = existing.map((st) =>
    st && st.count > 0 ? { itemId: st.itemId, count: st.count } : null,
  );
  const mapCounts: Record<string, number> = {};
  for (const [itemId, count] of Object.entries(counts ?? {})) {
    if (count > 0) mapCounts[itemId] = (mapCounts[itemId] ?? 0) + count;
  }

  const remaining: Record<string, number> = { ...mapCounts };
  const firstSlotById: Record<string, number> = {};
  for (let i = 0; i < slots.length; i++) {
    const st = slots[i];
    if (!st) continue;
    const rem = remaining[st.itemId] ?? 0;
    if (rem <= 0) {
      slots[i] = null;
      continue;
    }
    const take = Math.min(st.count, rem);
    if (take <= 0) {
      slots[i] = null;
      continue;
    }
    slots[i] = { itemId: st.itemId, count: take };
    remaining[st.itemId] = rem - take;
    if (firstSlotById[st.itemId] === undefined) firstSlotById[st.itemId] = i;
  }
  for (const [itemId, rem] of Object.entries(remaining)) {
    if (rem <= 0) continue;
    const first = firstSlotById[itemId];
    if (first !== undefined) {
      slots[first]!.count += rem;
      remaining[itemId] = 0;
    }
  }
  for (const [itemId, rem] of Object.entries(remaining)) {
    if (rem <= 0) continue;
    let target = -1;
    const hint = positions?.[itemId];
    if (Number.isInteger(hint) && hint! >= 0 && hint! < CONTAINER_CAPACITY.storage && !slots[hint!]) {
      target = hint!;
    }
    if (target < 0) target = slots.findIndex((s) => !s);
    if (target >= 0) slots[target] = { itemId, count: rem };
  }

  // 外部改动 storagePositions 时，将对应首堆叠移动到指定格位
  for (const [itemId, hint] of Object.entries(positions ?? {})) {
    if (!Number.isInteger(hint) || hint < 0 || hint >= CONTAINER_CAPACITY.storage) continue;
    const fromIdx = slots.findIndex((st) => st?.itemId === itemId);
    if (fromIdx < 0 || fromIdx === hint) continue;
    if (!slots[hint]) {
      slots[hint] = slots[fromIdx];
      slots[fromIdx] = null;
    } else if (slots[hint] && slots[hint]!.itemId !== itemId) {
      const occupant = slots[hint]!;
      if (positions?.[occupant.itemId] === fromIdx) {
        slots[hint] = slots[fromIdx];
        slots[fromIdx] = occupant;
      }
    }
  }
  return slots;
}

export interface NormalizedContainerLayouts {
  inventoryStacks: ItemStack[];
  bagStacks: ItemStack[];
  storageSlots: Array<ItemStack | null>;
  storagePositions: Record<string, number>;
}

/** 依据现有计数表与位置提示，生成一致的三容器堆叠布局（幂等） */
export function normalizeContainerLayouts(state: GameState): NormalizedContainerLayouts {
  const inventoryStacks = reconcileListStacks(state.inventoryStacks, state.inventory);
  const bagStacks = reconcileListStacks(state.bagStacks, state.bagContents);
  const storageSlots = reconcileStorageSlots(state.storageSlots, state.storage, state.storagePositions);
  return {
    inventoryStacks,
    bagStacks,
    storageSlots,
    storagePositions: storagePositionsFromSlots(storageSlots),
  };
}

export function sameStackList(
  a: ReadonlyArray<ItemStack> | undefined,
  b: ReadonlyArray<ItemStack>,
): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].itemId !== b[i].itemId || a[i].count !== b[i].count) return false;
  }
  return true;
}

export function sameStorageSlots(
  a: ReadonlyArray<ItemStack | null> | undefined,
  b: ReadonlyArray<ItemStack | null>,
): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const sa = a[i];
    const sb = b[i];
    if (!sa && !sb) continue;
    if (!sa || !sb || sa.itemId !== sb.itemId || sa.count !== sb.count) return false;
  }
  return true;
}

export function samePositions(a: Record<string, number> | undefined, b: Record<string, number>): boolean {
  if (!a) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return kb.every((k) => a[k] === b[k]);
}

export function getEffectiveInventoryStacks(state: GameState): ItemStack[] {
  if (Array.isArray(state.inventoryStacks)) {
    return state.inventoryStacks
      .filter((st) => st && st.count > 0)
      .map((st) => ({ itemId: st.itemId, count: st.count }));
  }
  return stacksFromCountsSorted(state.inventory);
}

export function getEffectiveBagStacks(state: GameState): ItemStack[] {
  if (Array.isArray(state.bagStacks)) {
    return state.bagStacks
      .filter((st) => st && st.count > 0)
      .map((st) => ({ itemId: st.itemId, count: st.count }));
  }
  return stacksFromCountsSorted(state.bagContents);
}

export function getEffectiveStorageSlots(state: GameState): Array<ItemStack | null> {
  if (Array.isArray(state.storageSlots) && state.storageSlots.length === CONTAINER_CAPACITY.storage) {
    return state.storageSlots.map((st) => (st && st.count > 0 ? { itemId: st.itemId, count: st.count } : null));
  }
  return buildStorageSlotsFromCounts(state.storage, state.storagePositions);
}

export function inventoryUsedSlots(
  stacks: ReadonlyArray<ItemStack>,
  bagStacksCount: number,
): number {
  let used = 0;
  for (const st of stacks) {
    if (!st || st.count <= 0) continue;
    if (st.itemId === NOAH_BAG_STACK_ID) used += Math.max(1, bagStacksCount);
    else used += 1;
  }
  return used;
}

export function bagUsedSlots(stacks: ReadonlyArray<ItemStack>): number {
  return stacks.filter((st) => st && st.count > 0).length;
}

export function isBagEquippedIn(state: GameState): boolean {
  return state.equipment?.backpack?.itemId === NOAH_BAG_STACK_ID;
}
