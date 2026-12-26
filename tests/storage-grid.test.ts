import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, SaveManager, MemoryStorageAdapter } from '../src/core';
import { STORAGE_SLOTS, getStorageSlots } from '../src/core/storageGrid';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 31 });
  return { engine, saves };
}

function occupied(engine: GameEngine): Array<[string, number]> {
  return getStorageSlots(engine.store.getState())
    .map((occ, idx) => (occ ? ([occ.itemId, idx] as [string, number]) : null))
    .filter((x): x is [string, number] => x !== null);
}

describe('储物箱 40 格固定位置与拖拽交换', () => {
  it('按 storagePositions 固定位置渲染，不按物品名自动排序；缺少位置的物品落入最早空位', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.storage = { rations: 2, moss_water: 3, herb: 1, milk: 1 };
      s.storagePositions = { herb: 7, rations: 2, moss_water: 30 };
    });
    const s = engine.store.getState();
    const slots = getStorageSlots(s);
    expect(slots).toHaveLength(STORAGE_SLOTS);
    expect(slots[2]).toEqual({ itemId: 'rations', count: 2 });
    expect(slots[7]).toEqual({ itemId: 'herb', count: 1 });
    expect(slots[30]).toEqual({ itemId: 'moss_water', count: 3 });
    // milk 无位置记录：落到最早空位 0（而不是按名字排到末尾/开头）
    expect(slots[0]).toEqual({ itemId: 'milk', count: 1 });
    expect(occupied(engine)).toEqual([
      ['milk', 0],
      ['rations', 2],
      ['herb', 7],
      ['moss_water', 30],
    ]);
  });

  it('储物箱内部拖拽：空格移动格位、已有物品格交换格位；原位/越界无效', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.storage = { rations: 2, herb: 1 };
      s.storagePositions = { rations: 3, herb: 9 };
    });
    // 移动到空格 0
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'herb', from: 'storage', to: 'storage', fromSlot: 9, toSlot: 0 })).toBe(true);
    expect(occupied(engine)).toEqual([
      ['herb', 0],
      ['rations', 3],
    ]);
    // 拖到已有物品格 0 -> 交换
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'storage', to: 'storage', fromSlot: 3, toSlot: 0 })).toBe(true);
    expect(occupied(engine)).toEqual([
      ['rations', 0],
      ['herb', 3],
    ]);
    // 无效格位 / 原位不动
    const before = JSON.stringify(engine.store.getState().storagePositions);
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'storage', to: 'storage', fromSlot: 0, toSlot: 0 })).toBe(false);
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'storage', to: 'storage', fromSlot: 0, toSlot: 99 })).toBe(false);
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'herb', from: 'storage', to: 'storage', fromSlot: 3, toSlot: -1 })).toBe(false);
    expect(JSON.stringify(engine.store.getState().storagePositions)).toBe(before);
  });

  it('跨容器拖拽：背包/包内拖入储物箱指定格位，拖到已有物品格交换；储物箱拖回背包卡片同样交换', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([
      { type: 'addItem', itemId: 'milk', count: 1 },
      { type: 'addItem', itemId: 'bandage', count: 2 },
      { type: 'grantNoahBag' },
    ]);
    engine.store.mutate((s) => {
      s.storage = { rations: 3, herb: 1 };
      s.storagePositions = { rations: 3, herb: 9 };
      s.inventory.rations = 0;
    });
    // 背包牛奶拖到储物箱空格 5
    expect(
      engine.dispatch({ type: 'MOVE_ITEM', itemId: 'milk', from: 'inventory', to: 'storage', toSlot: 5 }),
    ).toBe(true);
    expect(engine.store.getState().inventory.milk ?? 0).toBe(0);
    expect(getStorageSlots(engine.store.getState())[5]).toEqual({ itemId: 'milk', count: 1 });
    // 背包绷带拖到储物箱已有干粮的格位 3 -> 交换：干粮回到背包，绷带进入格位 3
    expect(
      engine.dispatch({ type: 'MOVE_ITEM', itemId: 'bandage', from: 'inventory', to: 'storage', toSlot: 3 }),
    ).toBe(true);
    let s = engine.store.getState();
    expect(getStorageSlots(s)[3]).toEqual({ itemId: 'bandage', count: 2 });
    expect(s.inventory.bandage ?? 0).toBe(0);
    expect(s.inventory.rations).toBe(3);
    // 储物箱绷带拖回背包已有干粮卡片 -> 交换：绷带回背包，干粮回储物箱格位 3
    expect(
      engine.dispatch({
        type: 'MOVE_ITEM',
        itemId: 'bandage',
        from: 'storage',
        fromSlot: 3,
        to: 'inventory',
        targetItemId: 'rations',
      }),
    ).toBe(true);
    s = engine.store.getState();
    expect(s.inventory.bandage).toBe(2);
    expect(s.inventory.rations ?? 0).toBe(0);
    expect(getStorageSlots(s)[3]).toEqual({ itemId: 'rations', count: 3 });
    // 诺亚的包内清水拖到储物箱空格 12
    expect(
      engine.dispatch({ type: 'MOVE_ITEM', itemId: 'moss_water', from: 'bag', to: 'storage', toSlot: 12 }),
    ).toBe(true);
    s = engine.store.getState();
    expect(getStorageSlots(s)[12]).toEqual({ itemId: 'moss_water', count: 2 });
    expect(s.bagContents.moss_water ?? 0).toBe(0);
  });

  it('多容器分栏批量存取：全部取出优先主背包再入包，随身背包列不提供全部取出', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'grantNoahBag' }]);
    engine.store.mutate((s) => {
      s.inventory = { rations: 2, moss_water: 1 };
      s.bagContents = { ember_stone: 1, herb: 2 };
      s.storage = {};
      s.storagePositions = {};
    });
    // 诺亚的包列：全部存入只动包内物品
    expect(engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: true, container: 'bag' })).toBe(true);
    let s = engine.store.getState();
    expect(s.bagContents).toEqual({});
    expect(s.inventory).toMatchObject({ rations: 2, moss_water: 1 });
    expect(s.storage).toMatchObject({ ember_stone: 1, herb: 2 });
    // 诺亚的包列：全部取出优先放进主背包，主背包足够时包内不变
    expect(engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: false, container: 'bag' })).toBe(true);
    s = engine.store.getState();
    expect(s.storage).toEqual({});
    expect(s.inventory).toMatchObject({ rations: 2, moss_water: 1, ember_stone: 1, herb: 2 });
    expect(s.bagContents).toEqual({});
    // 主背包列：全部存入只动主背包
    expect(engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: true, container: 'inventory' })).toBe(true);
    s = engine.store.getState();
    expect(s.inventory).toEqual({});
    expect(s.bagContents).toEqual({});
    expect(s.storage).toMatchObject({ rations: 2, moss_water: 1, ember_stone: 1, herb: 2 });

    // 主背包仅剩 1 格：储物箱列全部取出先填满主背包，溢出部分进入已装备的包
    engine.store.mutate((st) => {
      st.inventory = {
        rations: 1,
        moss_water: 1,
        herb: 1,
        milk: 1,
        bandage: 1,
        warm_bread: 1,
        noah_shampoo: 1,
      };
      st.bagContents = {};
      st.storage = { ember_stone: 1, saltbane: 1, energy_can: 1 };
      st.storagePositions = { ember_stone: 0, saltbane: 1, energy_can: 2 };
    });
    expect(engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: false, container: 'storage' })).toBe(true);
    s = engine.store.getState();
    expect(s.inventory.ember_stone).toBe(1);
    expect(s.inventory.saltbane ?? 0).toBe(0);
    expect(s.bagContents).toEqual({ saltbane: 1, energy_can: 1 });
    expect(s.storage).toEqual({});
    expect(getStorageSlots(s).filter(Boolean)).toHaveLength(0);

    // 储物箱列：全部存入汇总主背包与诺亚的包
    expect(engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: true, container: 'storage' })).toBe(true);
    s = engine.store.getState();
    expect(s.inventory).toEqual({});
    expect(s.bagContents).toEqual({});
    expect(s.storage).toMatchObject({
      rations: 1,
      moss_water: 1,
      herb: 1,
      milk: 1,
      bandage: 1,
      warm_bread: 1,
      noah_shampoo: 1,
      ember_stone: 1,
      saltbane: 1,
      energy_can: 1,
    });
  });

  it('装备背包列点击全部取出：优先放满随身背包，剩余物品再进入包内', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'grantNoahBag' }]);
    engine.store.mutate((st) => {
      st.inventory = {
        rations: 1,
        moss_water: 1,
        herb: 1,
        milk: 1,
        bandage: 1,
        warm_bread: 1,
        noah_shampoo: 1,
      };
      st.bagContents = {};
      st.storage = { ember_stone: 1, saltbane: 1, energy_can: 1 };
      st.storagePositions = { ember_stone: 0, saltbane: 1, energy_can: 2 };
    });
    expect(engine.dispatch({ type: 'STORAGE_TRANSFER_ALL', toStorage: false, container: 'bag' })).toBe(true);
    const s = engine.store.getState();
    expect(s.inventory.ember_stone).toBe(1);
    expect(s.inventory.saltbane ?? 0).toBe(0);
    expect(s.bagContents).toEqual({ saltbane: 1, energy_can: 1 });
    expect(s.storage).toEqual({});
  });

  it('格位顺序随存档往返保持一致，旧格式缺省 storagePositions 时按空表补齐', () => {
    const { engine, saves } = makeEngine();
    engine.store.mutate((s) => {
      s.storage = { herb: 1, rations: 2 };
      s.storagePositions = { herb: 20, rations: 4 };
    });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const loaded = saves.load('manual_1');
    expect(loaded.storagePositions).toEqual({ herb: 20, rations: 4 });
    expect(getStorageSlots(loaded)[20]).toEqual({ itemId: 'herb', count: 1 });
    expect(getStorageSlots(loaded)[4]).toEqual({ itemId: 'rations', count: 2 });
  });
});
