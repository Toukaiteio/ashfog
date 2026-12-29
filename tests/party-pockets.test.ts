import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { renderBagExtensionHtml } from '../src/ui/equipmentView';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 41 });
  engine.store.mutate((s) => {
    s.locationId = 'dorm_hub';
    s.phase = 'world';
    s.npcs.noah.met = true;
    s.npcs.noah.status = 'normal';
    s.npcs.noah.isCompanion = true;
    s.inventory = { rations: 3 };
    s.inventoryStacks = [{ itemId: 'rations', count: 3 }];
  });
  return { engine, reg };
}

describe('同行角色随身口袋', () => {
  it('同行角色显示 2 格口袋；物品移入口袋不计负重、不能被直接使用，取回后可正常使用', () => {
    const { engine } = makeEngine();
    expect(renderBagExtensionHtml(engine)).toContain('诺亚的随身口袋');
    expect(renderBagExtensionHtml(engine)).toContain('0 / 2 格');
    const loadBefore = engine.store.getState().stats.load;

    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'inventory', to: 'party:noah', count: 3 })).toBe(true);
    let s = engine.store.getState();
    expect(s.inventory.rations ?? 0).toBe(0);
    expect(s.partyPockets?.noah).toEqual([{ itemId: 'rations', count: 3 }]);
    expect(s.stats.load).toBe(loadBefore - 3);
    expect(renderBagExtensionHtml(engine)).toContain('1 / 2 格');
    expect(engine.dispatch({ type: 'USE_ITEM', itemId: 'rations' })).toBe(false);
    expect(engine.store.getState().partyPockets?.noah?.[0].count).toBe(3);

    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'party:noah', to: 'inventory', count: 1 })).toBe(true);
    s = engine.store.getState();
    expect(s.inventory.rations).toBe(1);
    expect(s.partyPockets?.noah?.[0].count).toBe(2);
    expect(engine.dispatch({ type: 'USE_ITEM', itemId: 'rations' })).toBe(true);
    expect(engine.store.getState().inventory.rations ?? 0).toBe(0);
    expect(engine.store.getState().partyPockets?.noah?.[0].count).toBe(2);
  });

  it('临时离队隐藏口袋但保留内容，重新入队后恢复', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'inventory', to: 'party:noah', count: 3 });

    expect(engine.dispatch({ type: 'TOGGLE_PARTY_MEMBER', npcId: 'noah' })).toBe(true);
    expect(renderBagExtensionHtml(engine)).not.toContain('诺亚的随身口袋');
    expect(engine.store.getState().partyPockets?.noah).toEqual([{ itemId: 'rations', count: 3 }]);

    expect(engine.dispatch({ type: 'TOGGLE_PARTY_MEMBER', npcId: 'noah' })).toBe(true);
    expect(renderBagExtensionHtml(engine)).toContain('诺亚的随身口袋');
    expect(renderBagExtensionHtml(engine)).toContain('1 / 2 格');
  });

  it('永久离场时尽量转入储物箱；箱满余物作为遗留物品可取回但不可再存入', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'inventory', to: 'party:noah', count: 3 });

    engine.effects.dispatch([{ type: 'removeNpcPermanently', npcId: 'noah' }]);
    let s = engine.store.getState();
    expect(s.partyPockets?.noah).toBeUndefined();
    expect(s.storage.rations).toBe(3);

    const full = makeEngine();
    full.engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'inventory', to: 'party:noah', count: 3 });
    full.engine.store.mutate((st) => {
      st.storageSlots = Array.from({ length: 40 }, (_, idx) => ({ itemId: `mock_${idx}`, count: 1 }));
      st.storage = Object.fromEntries(Array.from({ length: 40 }, (_, idx) => [`mock_${idx}`, 1]));
      st.inventory = { rations: 1 };
      st.inventoryStacks = [{ itemId: 'rations', count: 1 }];
    });
    full.engine.effects.dispatch([{ type: 'removeNpcPermanently', npcId: 'noah' }]);
    s = full.engine.store.getState();
    expect(s.partyPockets?.noah).toEqual([{ itemId: 'rations', count: 3 }]);
    expect(renderBagExtensionHtml(full.engine)).toContain('诺亚的遗留物品');

    expect(full.engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'inventory', to: 'party:noah', count: 1 })).toBe(false);
    expect(full.engine.dispatch({ type: 'MOVE_ITEM', itemId: 'rations', from: 'party:noah', to: 'inventory', count: 1 })).toBe(true);
    s = full.engine.store.getState();
    expect(s.inventory.rations).toBe(2);
    expect(s.partyPockets?.noah?.[0].count).toBe(2);
  });

  it('诺亚的包不能放入随身口袋', () => {
    const { engine } = makeEngine();
    engine.store.mutate((s) => {
      s.inventory.equip_noah_bag = 1;
      s.inventoryStacks = [{ itemId: 'equip_noah_bag', count: 1 }];
    });
    expect(engine.dispatch({ type: 'MOVE_ITEM', itemId: 'equip_noah_bag', from: 'inventory', to: 'party:noah' })).toBe(false);
  });
});
