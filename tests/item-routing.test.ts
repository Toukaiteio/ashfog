import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { evaluateCondition } from '../src/core/ConditionEvaluator';
import { NOAH_BAG_ITEM_ID, bagContentsUsed, mainPackUsedSlots, ownsItemAnywhere } from '../src/core/equipment';
import { isPureQuestItem } from '../src/core/itemRouting';
import { renderQuestItemsSectionHtml } from '../src/ui/equipmentView';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg, saves };
}

describe('纯任务物品容器与 addItem 智能路由', () => {
  it('纯任务物品进入 questItems 不占背包格；有通用用途的 quest 物品仍进普通背包', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });

    expect(isPureQuestItem(reg.items.get('oran_ticket'))).toBe(true);
    expect(isPureQuestItem(reg.items.get('dorm_spare_key'))).toBe(true);
    expect(isPureQuestItem(reg.items.get('anchor_lamp'))).toBe(true);
    expect(isPureQuestItem(reg.items.get('brass_whistle'))).toBe(false);
    expect(isPureQuestItem(reg.items.get('observation_notes'))).toBe(false);

    // 未持有纯任务物品时 UI 为空
    expect(renderQuestItemsSectionHtml(engine)).toBe('');

    engine.effects.dispatch([
      { type: 'addItem', itemId: 'oran_ticket', count: 1 },
      { type: 'addItem', itemId: 'dorm_spare_key', count: 1 },
      { type: 'addItem', itemId: 'anchor_lamp', count: 1 },
      { type: 'addItem', itemId: 'brass_whistle', count: 1 },
      { type: 'addItem', itemId: 'observation_notes', count: 1 },
    ]);

    const s = engine.store.getState();
    expect(s.questItems?.oran_ticket).toBe(1);
    expect(s.questItems?.dorm_spare_key).toBe(1);
    expect(s.questItems?.anchor_lamp).toBe(1);
    expect(s.inventory.oran_ticket ?? 0).toBe(0);
    expect(s.inventory.dorm_spare_key ?? 0).toBe(0);
    expect(s.inventory.anchor_lamp ?? 0).toBe(0);
    // 有通用用途的铜哨与观察手记留在普通背包
    expect(s.inventory.brass_whistle).toBe(1);
    expect(s.inventory.observation_notes).toBe(1);
    expect(mainPackUsedSlots(s)).toBe(2);

    // hasItem / ownsItemAnywhere 均能识别 questItems
    expect(evaluateCondition({ hasItem: 'dorm_spare_key', count: 1 }, { state: s, reg })).toBe(true);
    expect(ownsItemAnywhere(s, 'anchor_lamp')).toBe(true);

    // UI 渲染 3 个格子（每多 1 件加 1 格）
    const html = renderQuestItemsSectionHtml(engine);
    expect((html.match(/data-quest-item="1"/g) ?? []).length).toBe(3);

    // removeItem 可正常扣除纯任务物品
    engine.effects.dispatch([{ type: 'removeItem', itemId: 'oran_ticket', count: 1 }]);
    expect(engine.store.getState().questItems?.oran_ticket ?? 0).toBe(0);
    expect((renderQuestItemsSectionHtml(engine).match(/data-quest-item="1"/g) ?? []).length).toBe(2);
  });

  it('addItem 优先堆叠、其次进已装备的诺亚的包，全部满格时进入 pendingLoot 并触发 LOOT_OVERFLOW', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 2 });
    const overflows: Array<Array<{ itemId: string; count: number }>> = [];
    engine.bus.on('LOOT_OVERFLOW', ({ items }) => overflows.push(items));

    // 装备诺亚的包（6 格）并填满主背包 8 格
    engine.effects.dispatch([{ type: 'grantNoahBag' }]);
    engine.store.mutate((s) => {
      s.equipment.backpack = { itemId: NOAH_BAG_ITEM_ID, durability: 100, maxDurability: 100 };
      s.inventory = {
        rations: 1,
        moss_water: 1,
        stone_shard: 1,
        campus_junk: 1,
        herb: 1,
        distilled_water: 1,
        bandage: 1,
        milk: 1,
      };
      s.bagContents = {};
      s.inventoryStacks = undefined;
      s.bagStacks = undefined;
    });
    expect(mainPackUsedSlots(engine.store.getState())).toBe(8);

    // 1) 同名物品优先堆叠进主背包（不新增格数、不溢出）
    engine.effects.dispatch([{ type: 'addItem', itemId: 'rations', count: 2 }]);
    expect(engine.store.getState().inventory.rations).toBe(3);
    expect(mainPackUsedSlots(engine.store.getState())).toBe(8);
    expect(overflows.length).toBe(0);

    // 2) 新物品自动进入已装备的诺亚的包（6 格）
    const bagItems = ['mat_cloth', 'mat_tape', 'mat_metal', 'mat_wire', 'mat_dust', 'clean_linen'];
    for (const id of bagItems) {
      engine.effects.dispatch([{ type: 'addItem', itemId: id, count: 1 }]);
    }
    expect(mainPackUsedSlots(engine.store.getState())).toBe(8);
    expect(bagContentsUsed(engine.store.getState())).toBe(6);
    expect(overflows.length).toBe(0);

    // 3) 包内已有同名物品优先堆叠进包内
    engine.effects.dispatch([{ type: 'addItem', itemId: 'mat_cloth', count: 2 }]);
    expect(engine.store.getState().bagContents.mat_cloth).toBe(3);
    expect(overflows.length).toBe(0);

    // 4) 主背包 8/8 且诺亚的包 6/6 全满 → 新物品进入 pendingLoot 并触发 LOOT_OVERFLOW
    engine.effects.dispatch([{ type: 'addItem', itemId: 'coarse_soap', count: 2 }]);
    const s = engine.store.getState();
    expect(mainPackUsedSlots(s)).toBe(8);
    expect(bagContentsUsed(s)).toBe(6);
    expect(s.pendingLoot).toEqual([{ itemId: 'coarse_soap', count: 2 }]);
    expect(overflows.length).toBe(1);

    // 5) 替换主背包里的 bandage → coarse_soap 进入背包，bandage 换回 pendingLoot
    expect(engine.dispatch({ type: 'TAKE_PENDING_LOOT', itemId: 'coarse_soap', to: 'inventory', swapItemId: 'bandage' })).toBe(true);
    const afterSwap = engine.store.getState();
    expect(afterSwap.inventory.coarse_soap).toBe(2);
    expect(afterSwap.inventory.bandage ?? 0).toBe(0);
    expect(afterSwap.pendingLoot).toEqual([{ itemId: 'bandage', count: 1 }]);
    expect(mainPackUsedSlots(afterSwap)).toBe(8);

    // 6) 丢弃剩余溢出
    expect(engine.dispatch({ type: 'DISCARD_PENDING_LOOT' })).toBe(true);
    expect(engine.store.getState().pendingLoot).toEqual([]);
  });

  it('questItems 与 pendingLoot 随存档往返保留', () => {
    const { engine, saves } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 3 });
    engine.store.mutate((s) => {
      s.questItems = { dorm_spare_key: 1, anchor_lamp: 1 };
      s.pendingLoot = [{ itemId: 'coarse_soap', count: 2 }];
    });
    saves.save('slot_1', engine.store.getState(), 'test');
    const loaded = saves.load('slot_1');
    expect(loaded.questItems).toEqual({ dorm_spare_key: 1, anchor_lamp: 1 });
    expect(loaded.pendingLoot).toEqual([{ itemId: 'coarse_soap', count: 2 }]);
  });
});
