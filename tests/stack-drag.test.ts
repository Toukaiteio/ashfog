import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, SaveManager, MemoryStorageAdapter } from '../src/core';
import { bagContentsUsed, mainPackUsedSlots } from '../src/core/equipment';
import {
  getEffectiveBagStacks,
  getEffectiveInventoryStacks,
  getEffectiveStorageSlots,
} from '../src/core/itemStacks';
import { getStorageSlots } from '../src/core/storageGrid';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 41 });
  engine.effects.dispatch([{ type: 'grantNoahBag' }]);
  const toasts: string[] = [];
  engine.bus.on('UI_TOAST', ({ textKey }: { textKey: string }) => toasts.push(textKey));
  return { engine, reg, saves, storage, toasts };
}

function invStackIndex(engine: GameEngine, itemId: string, nth = 0): number {
  let seen = 0;
  const stacks = getEffectiveInventoryStacks(engine.store.getState());
  for (let i = 0; i < stacks.length; i++) {
    if (stacks[i].itemId === itemId) {
      if (seen === nth) return i;
      seen++;
    }
  }
  return -1;
}

describe('三态拖拽拆分系统（引擎堆叠规划）', () => {
  it('单个模式跨容器：清水 ×3 拖入诺亚的包仅剥离 ×1，原格保留 ×2，负重按包内 80% 减重重算', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 3, rations: 2 };
      s.bagContents = {};
    });
    const before = engine.store.getState();
    expect(before.inventory.moss_water).toBe(3);
    expect(mainPackUsedSlots(before)).toBe(2);
    const loadBefore = before.stats.load;
    const from = invStackIndex(engine, 'moss_water');
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'bag',
        count: 1,
        fromStack: from,
      }),
    ).toBe(true);
    const s = engine.store.getState();
    expect(s.inventory.moss_water).toBe(2);
    expect(s.bagContents.moss_water).toBe(1);
    expect(bagContentsUsed(s)).toBe(1);
    expect(s.stats.load).toBeCloseTo(loadBefore - 0.8, 1);
    expect(getEffectiveInventoryStacks(s).find((st) => st.itemId === 'moss_water')?.count).toBe(2);
    expect(getEffectiveBagStacks(s)).toEqual([{ itemId: 'moss_water', count: 1 }]);
  });

  it('拆分模式确认数量后按指定数量转移，范围与默认值由 UI 约束为 1..count', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 5 };
      s.bagContents = {};
    });
    const from = invStackIndex(engine, 'moss_water');
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'bag',
        count: 2,
        fromStack: from,
      }),
    ).toBe(true);
    const s = engine.store.getState();
    expect(s.inventory.moss_water).toBe(3);
    expect(s.bagContents.moss_water).toBe(2);
  });

  it('同容器原地拆分：主背包 ×3 拖到空格拆成 ×2 与 ×1 两个独立格，拖回原格自身取消无事发生', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 3 };
      s.bagContents = {};
    });
    // 拖回原格自身（同 stack 索引）取消无事发生
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'inventory',
        count: 1,
        fromStack: 0,
        targetStack: 0,
      }),
    ).toBe(false);
    expect(getEffectiveInventoryStacks(engine.store.getState())).toEqual([
      { itemId: 'moss_water', count: 3 },
    ]);

    // 拖到同容器空格：剥离 1 个生成独立新格
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'inventory',
        count: 1,
        fromStack: 0,
        toEmptySlot: true,
      }),
    ).toBe(true);
    const s = engine.store.getState();
    expect(s.inventory.moss_water).toBe(3);
    const stacks = getEffectiveInventoryStacks(s);
    expect(stacks).toHaveLength(2);
    expect(stacks.map((st) => st.count).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(mainPackUsedSlots(s)).toBe(2);
  });

  it('储物箱同容器拆分：拖到空格生成第二格同物品堆叠，再拖回合并恢复单格', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = {};
      s.storage = { moss_water: 3 };
      s.storagePositions = { moss_water: 0 };
    });
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'storage',
        to: 'storage',
        fromSlot: 0,
        toSlot: 5,
        count: 1,
      }),
    ).toBe(true);
    let slots = getStorageSlots(engine.store.getState());
    expect(slots[0]).toEqual({ itemId: 'moss_water', count: 2 });
    expect(slots[5]).toEqual({ itemId: 'moss_water', count: 1 });
    expect(engine.store.getState().storage.moss_water).toBe(3);
    const storageUsed = getEffectiveStorageSlots(engine.store.getState()).filter(Boolean).length;
    expect(storageUsed).toBe(2);

    // 把拆分出的 1 个拖回原格合并
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'storage',
        to: 'storage',
        fromSlot: 5,
        toSlot: 0,
      }),
    ).toBe(true);
    slots = getStorageSlots(engine.store.getState());
    expect(slots[0]).toEqual({ itemId: 'moss_water', count: 3 });
    expect(slots[5]).toBeNull();
  });

  it('跨容器空白区域优先合并同名堆叠格；指定空格直接生成独立堆叠格', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 4 };
      s.bagContents = {};
      s.storage = { moss_water: 2 };
      s.storagePositions = { moss_water: 0 };
    });
    const from = invStackIndex(engine, 'moss_water');
    // 空白区域（未指定落点）→ 合并到储物箱已有同名格
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'storage',
        count: 1,
        fromStack: from,
      }),
    ).toBe(true);
    let s = engine.store.getState();
    expect(s.inventory.moss_water).toBe(3);
    expect(s.storage.moss_water).toBe(3);
    expect(getStorageSlots(s).filter((st) => st?.itemId === 'moss_water')).toHaveLength(1);

    // 指定空格 7 → 直接放入独立新格，不合并到槽位 0
    const from2 = invStackIndex(engine, 'moss_water');
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'storage',
        count: 1,
        fromStack: from2,
        toSlot: 7,
      }),
    ).toBe(true);
    s = engine.store.getState();
    expect(s.inventory.moss_water).toBe(2);
    expect(s.storage.moss_water).toBe(4);
    const slots = getStorageSlots(s);
    expect(slots[0]).toEqual({ itemId: 'moss_water', count: 3 });
    expect(slots[7]).toEqual({ itemId: 'moss_water', count: 1 });
  });

  it('满格拦截：无空格且无同名格时拒绝并提示目标空间不足；有同名格仍允许单个/拆分合并', () => {
    const { engine, reg, toasts } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 3, rations: 1 };
      s.bagContents = {
        herb: 1,
        milk: 1,
        bandage: 1,
        ember_stone: 1,
        saltbane: 1,
        moss_water: 2,
      };
    });
    expect(bagContentsUsed(engine.store.getState())).toBe(6);
    // 满格但存在同名清水格：剥离 1 个可合并
    const waterFrom = invStackIndex(engine, 'moss_water');
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'bag',
        count: 1,
        fromStack: waterFrom,
      }),
    ).toBe(true);
    let s = engine.store.getState();
    expect(s.inventory.moss_water).toBe(2);
    expect(s.bagContents.moss_water).toBe(3);
    expect(bagContentsUsed(s)).toBe(6);

    // 满格且无同名格（干粮不在包内）：拒绝并提示，源数量与包内容不变
    const rationsFrom = invStackIndex(engine, 'rations');
    const before = JSON.stringify(engine.store.getState().bagContents);
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'rations',
        from: 'inventory',
        to: 'bag',
        count: 1,
        fromStack: rationsFrom,
      }),
    ).toBe(false);
    s = engine.store.getState();
    expect(s.inventory.rations).toBe(1);
    expect(JSON.stringify(s.bagContents)).toBe(before);
    expect(toasts).toContain('equipment.ui.err_target_full');
    expect(reg.t('equipment.ui.err_target_full')).toBe('目标空间不足');

    // 满格且无同名格：即使拖到已有不同物品格上（整组/单个）也拒绝并提示，而不是交换
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'rations',
        from: 'inventory',
        to: 'bag',
        fromStack: rationsFrom,
        targetStack: 0,
      }),
    ).toBe(false);
    s = engine.store.getState();
    expect(s.inventory.rations).toBe(1);
    expect(s.inventory.milk ?? 0).toBe(0);
    expect(JSON.stringify(s.bagContents)).toBe(before);
  });

  it('诺亚的包同容器原地拆分：拖到空格生成独立新格，容量按格数计入 6 格上限', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = {};
      s.bagContents = { moss_water: 3 };
    });
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'bag',
        to: 'bag',
        count: 1,
        fromStack: 0,
        toEmptySlot: true,
      }),
    ).toBe(true);
    const s = engine.store.getState();
    expect(s.bagContents.moss_water).toBe(3);
    expect(getEffectiveBagStacks(s)).toEqual([
      { itemId: 'moss_water', count: 2 },
      { itemId: 'moss_water', count: 1 },
    ]);
    expect(bagContentsUsed(s)).toBe(2);
    // 拆分后的多堆叠可随存档往返保留
    expect(s.inventoryStacks).toEqual([]);
  });

  it('拆分后的多堆叠布局随存档往返保留，读档后负重与已用格数一致', () => {
    const { engine, saves } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 3 };
      s.bagContents = {};
      s.storage = { rations: 3 };
      s.storagePositions = { rations: 2 };
    });
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'moss_water',
        from: 'inventory',
        to: 'inventory',
        count: 1,
        fromStack: 0,
        toEmptySlot: true,
      }),
    ).toBe(true);
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'rations',
        from: 'storage',
        to: 'storage',
        fromSlot: 2,
        toSlot: 9,
        count: 1,
      }),
    ).toBe(true);
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const loaded = saves.load('manual_1');
    expect(loaded.inventoryStacks).toEqual([
      { itemId: 'moss_water', count: 2 },
      { itemId: 'moss_water', count: 1 },
    ]);
    const slots = getStorageSlots(loaded);
    expect(slots[2]).toEqual({ itemId: 'rations', count: 2 });
    expect(slots[9]).toEqual({ itemId: 'rations', count: 1 });
    expect(loaded.stats.load).toBeCloseTo(engine.store.getState().stats.load, 1);
    expect(mainPackUsedSlots(loaded)).toBe(2);
  });

  it('旧存档缺少堆叠布局字段时读取自动按计数表与储物箱位置归一化', () => {
    const { engine, saves, storage } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory = { moss_water: 2, rations: 1 };
      s.bagContents = { herb: 2 };
      s.storage = { ember_stone: 1, milk: 2 };
      s.storagePositions = { ember_stone: 12, milk: 4 };
    });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const key = 'save:manual_1';
    const env = JSON.parse(storage.data.get(key)!);
    delete env.state.inventoryStacks;
    delete env.state.bagStacks;
    delete env.state.storageSlots;
    storage.data.set(key, JSON.stringify(env));

    const loaded = saves.load('manual_1');
    expect(loaded.inventoryStacks).toBeUndefined();
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    const s = engine.store.getState();
    expect(s.inventoryStacks).toEqual([
      { itemId: 'moss_water', count: 2 },
      { itemId: 'rations', count: 1 },
    ]);
    expect(s.bagStacks).toEqual([{ itemId: 'herb', count: 2 }]);
    expect(getStorageSlots(s)[12]).toEqual({ itemId: 'ember_stone', count: 1 });
    expect(getStorageSlots(s)[4]).toEqual({ itemId: 'milk', count: 2 });
  });
});
