import type { GameState, ItemContainerId, ItemStack } from './types';
import {
  CONTAINER_CAPACITY,
  NOAH_BAG_STACK_ID,
  getEffectiveBagStacks,
  getEffectiveInventoryStacks,
  getEffectiveStorageSlots,
  inventoryUsedSlots,
} from './itemStacks';
import {
  PARTY_POCKET_SLOTS,
  canUsePartyPocketAsSource,
  canUsePartyPocketAsTarget,
  getPartyPocketStacks,
  isPartyPocketContainer,
  partyPocketContainerId,
  partyPocketNpcId,
} from './partyPockets';

export interface StackMoveParams {
  itemId: string;
  from: ItemContainerId;
  to: ItemContainerId;
  count?: number;
  fromSlot?: number;
  toSlot?: number;
  targetItemId?: string;
  fromStack?: number;
  targetStack?: number;
  toEmptySlot?: boolean;
}

export interface StackMovePlan {
  ok: boolean;
  errorKey?: string;
  inventory?: ItemStack[];
  bag?: ItemStack[];
  storage?: Array<ItemStack | null>;
  partyPockets?: Record<string, ItemStack[]>;
}

export const TARGET_FULL_KEY = 'equipment.ui.err_target_full';

/**
 * 三态堆叠拖拽规划（纯函数，无副作用）：
 * - count 缺省时移动整堆；count < 源数量时为剥离（单个或拆分）
 * - 同容器空格：整堆移动位置（储物箱）/ 剥离生成独立新格（主背包、包内）
 * - 跨容器：空白区域或同名格优先合并；指定空格直接放置；不同物品占用格整堆交换
 * - 满格但存在同名堆叠格时仍允许剥离并合并；既无空格又无同名格时返回目标空间不足
 */
export function planStackMove(state: GameState, params: StackMoveParams): StackMovePlan {
  const { from, to, itemId } = params;
  const invRef = getEffectiveInventoryStacks(state);
  const bagRef = getEffectiveBagStacks(state);
  const storageRef = getEffectiveStorageSlots(state);
  const pocketRefs: Record<string, ItemStack[]> = {};
  for (const npcId of Object.keys(state.partyPockets ?? {})) {
    pocketRefs[npcId] = getPartyPocketStacks(state, npcId);
  }
  const pocketRef = (npcId: string): ItemStack[] => {
    if (!pocketRefs[npcId]) pocketRefs[npcId] = [];
    return pocketRefs[npcId];
  };
  const sourcePocketId = partyPocketNpcId(from);
  const targetPocketId = partyPocketNpcId(to);
  if (isPartyPocketContainer(from) && !sourcePocketId) return { ok: false };
  if (isPartyPocketContainer(to) && !targetPocketId) return { ok: false };
  if (sourcePocketId && !canUsePartyPocketAsSource(state, sourcePocketId)) return { ok: false };
  if (targetPocketId && !canUsePartyPocketAsTarget(state, targetPocketId)) return { ok: false };
  if (targetPocketId && itemId === NOAH_BAG_STACK_ID) return { ok: false, errorKey: TARGET_FULL_KEY };
  const bagEquipped = state.equipment?.backpack?.itemId === NOAH_BAG_STACK_ID;
  if ((from === 'bag' || to === 'bag') && !bagEquipped) return { ok: false };

  const fail = (errorKey?: string): StackMovePlan => (errorKey ? { ok: false, errorKey } : { ok: false });
  const touched = new Set<ItemContainerId>();

  let srcIndex = -1;
  let srcStack: ItemStack | null = null;
  if (from === 'storage') {
    srcIndex = params.fromStack ?? params.fromSlot ?? storageRef.findIndex((st) => st?.itemId === itemId);
    const occ =
      srcIndex >= 0 && srcIndex < CONTAINER_CAPACITY.storage ? storageRef[srcIndex] : null;
    if (!occ || occ.itemId !== itemId) return fail();
    srcStack = { ...occ };
  } else {
    const list =
      from === 'inventory' ? invRef : from === 'bag' ? bagRef : pocketRef(sourcePocketId!);
    srcIndex = params.fromStack ?? (params.fromSlot !== undefined ? params.fromSlot : -1);
    if (srcIndex < 0) srcIndex = list.findIndex((st) => st.itemId === itemId);
    if (srcIndex < 0 || srcIndex >= list.length || list[srcIndex].itemId !== itemId) return fail();
    srcStack = { ...list[srcIndex] };
  }

  const srcCount = srcStack.count;
  const requested = params.count === undefined ? srcCount : Math.floor(params.count);
  if (!Number.isFinite(requested) || requested <= 0) return fail();
  const moved = Math.min(srcCount, requested);
  if (moved <= 0) return fail();
  const isPeel = moved < srcCount;

  const consumeSource = (amount: number): void => {
    if (from === 'storage') {
      const cur = storageRef[srcIndex];
      if (!cur) return;
      const left = cur.count - amount;
      if (left <= 0) storageRef[srcIndex] = null;
      else storageRef[srcIndex] = { itemId: cur.itemId, count: left };
    } else {
      const list =
        from === 'inventory' ? invRef : from === 'bag' ? bagRef : pocketRef(sourcePocketId!);
      const cur = list[srcIndex];
      if (!cur) return;
      const left = cur.count - amount;
      if (left <= 0) list.splice(srcIndex, 1);
      else list[srcIndex] = { itemId: cur.itemId, count: left };
    }
    touched.add(from);
  };

  const replaceSourceWith = (stack: ItemStack): void => {
    if (from === 'storage') {
      storageRef[srcIndex] = { ...stack };
    } else {
      const list =
        from === 'inventory' ? invRef : from === 'bag' ? bagRef : pocketRef(sourcePocketId!);
      list[srcIndex] = { ...stack };
    }
    touched.add(from);
  };

  const finalize = (): StackMovePlan => {
    if (inventoryUsedSlots(invRef, bagRef.length) > CONTAINER_CAPACITY.inventory) {
      return fail(TARGET_FULL_KEY);
    }
    if (bagRef.length > CONTAINER_CAPACITY.bag) return fail(TARGET_FULL_KEY);
    for (const [npcId, list] of Object.entries(pocketRefs)) {
      if (!touched.has(partyPocketContainerId(npcId))) continue;
      if (list.length > PARTY_POCKET_SLOTS) return fail(TARGET_FULL_KEY);
      if (list.some((st) => st.itemId === NOAH_BAG_STACK_ID)) return fail();
    }
    const out: StackMovePlan = { ok: true };
    if (touched.has('inventory')) out.inventory = invRef;
    if (touched.has('bag')) out.bag = bagRef;
    if (touched.has('storage')) out.storage = storageRef;
    if ([...touched].some((id) => isPartyPocketContainer(id))) out.partyPockets = pocketRefs;
    return out;
  };
  const targetContainerFull = (): boolean => {
    if (to === 'storage') return !storageRef.some((st) => !st);
    if (to === 'bag') return bagRef.length >= CONTAINER_CAPACITY.bag;
    if (targetPocketId) return pocketRef(targetPocketId).length >= PARTY_POCKET_SLOTS;
    return inventoryUsedSlots(invRef, bagRef.length) >= CONTAINER_CAPACITY.inventory;
  };
  const targetHasSameNameStack = (): boolean => {
    if (to === 'storage') return storageRef.some((st) => st?.itemId === itemId);
    if (to === 'bag') return bagRef.some((st) => st.itemId === itemId);
    if (targetPocketId) return pocketRef(targetPocketId).some((st) => st.itemId === itemId);
    return invRef.some((st) => st.itemId === itemId);
  };

  /* -------------------- 同容器 -------------------- */
  if (from === to) {
    if (from === 'storage') {
      let toIdx = params.toSlot ?? params.targetStack;
      // 拖到储物栏空白处时落到第一个空格；没有空格则按满格处理。
      if (toIdx === undefined) toIdx = storageRef.findIndex((st) => !st);
      if (toIdx === undefined || !Number.isInteger(toIdx) || toIdx < 0 || toIdx >= CONTAINER_CAPACITY.storage) {
        return fail(TARGET_FULL_KEY);
      }
      if (toIdx === srcIndex) return fail();
      const target = storageRef[toIdx];
      if (target && target.itemId !== itemId) {
        if (isPeel) return fail(TARGET_FULL_KEY);
        const tmp = storageRef[srcIndex]!;
        storageRef[srcIndex] = { ...target };
        storageRef[toIdx] = { ...tmp };
        touched.add('storage');
        return finalize();
      }
      if (target && target.itemId === itemId) {
        target.count += moved;
        const left = srcCount - moved;
        if (left <= 0) storageRef[srcIndex] = null;
        else storageRef[srcIndex] = { itemId, count: left };
        touched.add('storage');
        return finalize();
      }
      if (isPeel) {
        storageRef[toIdx] = { itemId, count: moved };
        storageRef[srcIndex] = { itemId, count: srcCount - moved };
      } else {
        storageRef[toIdx] = { itemId, count: srcCount };
        storageRef[srcIndex] = null;
      }
      touched.add('storage');
      return finalize();
    }

    // 主背包 / 诺亚的包 / 队友口袋：同容器空位剥离为独立新堆叠格；拖回原格取消
    const list =
      from === 'inventory' ? invRef : from === 'bag' ? bagRef : pocketRef(sourcePocketId!);
    let targetIdx: number | undefined;
    if (params.targetStack !== undefined) {
      targetIdx = params.targetStack;
      if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= list.length) return fail();
    } else if (params.targetItemId) {
      const found = list.findIndex((st) => st.itemId === params.targetItemId);
      if (found >= 0) targetIdx = found;
    }
    if (targetIdx !== undefined) {
      if (targetIdx === srcIndex) return fail();
      const target = list[targetIdx];
      if (!target) return fail();
      if (target.itemId === itemId) {
        target.count += moved;
        const left = srcCount - moved;
        if (left <= 0) list.splice(srcIndex, 1);
        else list[srcIndex] = { itemId, count: left };
        touched.add(from);
        return finalize();
      }
      if (isPeel) return fail(TARGET_FULL_KEY);
      const tmp = list[srcIndex];
      list[srcIndex] = { ...target };
      list[targetIdx] = { ...tmp };
      touched.add(from);
      return finalize();
    }
    const explicitEmpty =
      params.toEmptySlot === true ||
      (params.toSlot !== undefined && params.targetStack === undefined && !params.targetItemId);
    if (!explicitEmpty) return fail();
    if (isPeel) {
      list[srcIndex] = { itemId, count: srcCount - moved };
      list.push({ itemId, count: moved });
    } else {
      // 整组拖到同容器空格：整堆移动到末尾空位，不再被误判为无效操作。
      const [stack] = list.splice(srcIndex, 1);
      list.push({ ...stack });
    }
    touched.add(from);
    return finalize();
  }

  /* -------------------- 跨容器 -------------------- */
  if (to === 'storage') {
    const toIdx = params.toSlot;
    if (toIdx !== undefined && (!Number.isInteger(toIdx) || toIdx < 0 || toIdx >= CONTAINER_CAPACITY.storage)) {
      return fail();
    }
    if (toIdx !== undefined) {
      const occ = storageRef[toIdx];
      if (occ) {
        if (occ.itemId === itemId) {
          occ.count += moved;
          consumeSource(moved);
          touched.add('storage');
          return finalize();
        }
        if (isPeel) return fail(TARGET_FULL_KEY);
        if (targetContainerFull() && !targetHasSameNameStack()) return fail(TARGET_FULL_KEY);
        const occCopy = { ...occ };
        storageRef[toIdx] = { ...srcStack };
        replaceSourceWith(occCopy);
        touched.add('storage');
        return finalize();
      }
      storageRef[toIdx] = { itemId, count: moved };
      consumeSource(moved);
      touched.add('storage');
      return finalize();
    }
    const sameIdx = storageRef.findIndex((st) => st?.itemId === itemId);
    if (sameIdx >= 0) {
      storageRef[sameIdx]!.count += moved;
      consumeSource(moved);
      touched.add('storage');
      return finalize();
    }
    const emptyIdx = storageRef.findIndex((st) => !st);
    if (emptyIdx < 0) return fail(TARGET_FULL_KEY);
    storageRef[emptyIdx] = { itemId, count: moved };
    consumeSource(moved);
    touched.add('storage');
    return finalize();
  }

  // to === 'inventory' | 'bag' | 队友口袋
  const targetList =
    to === 'inventory' ? invRef : to === 'bag' ? bagRef : pocketRef(targetPocketId!);
  let targetIdx: number | undefined = params.targetStack;
  if (targetIdx !== undefined) {
    if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= targetList.length) return fail();
  } else if (params.targetItemId) {
    const found = targetList.findIndex((st) => st.itemId === params.targetItemId);
    if (found >= 0) targetIdx = found;
  }
  const explicitEmpty =
    targetIdx === undefined && (params.toEmptySlot === true || params.toSlot !== undefined);

  if (targetIdx !== undefined) {
    const target = targetList[targetIdx];
    if (!target) return fail();
    if (target.itemId === itemId) {
      target.count += moved;
      consumeSource(moved);
      touched.add(to);
      return finalize();
    }
    if (isPeel) return fail(TARGET_FULL_KEY);
    if (targetContainerFull() && !targetHasSameNameStack()) return fail(TARGET_FULL_KEY);
    const targetCopy = { ...target };
    targetList[targetIdx] = { ...srcStack };
    replaceSourceWith(targetCopy);
    touched.add(to);
    return finalize();
  }

  if (explicitEmpty) {
    targetList.push({ itemId, count: moved });
    consumeSource(moved);
    touched.add(to);
    return finalize();
  }

  // 空白区域：优先合并进已有同名堆叠格，无同名再占新格
  const sameIdx = targetList.findIndex((st) => st.itemId === itemId);
  if (sameIdx >= 0) {
    targetList[sameIdx].count += moved;
    consumeSource(moved);
    touched.add(to);
    return finalize();
  }
  targetList.push({ itemId, count: moved });
  consumeSource(moved);
  touched.add(to);
  return finalize();
}
