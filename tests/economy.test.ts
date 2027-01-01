import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { STARTING_KRONER, TRAIN_FARE } from '../src/core/economy';
import { currentShop, shopOfferReason } from '../src/core/systems/shops';
import { CONTAINER_CAPACITY } from '../src/core/itemStacks';
import { isPureQuestItem } from '../src/core/itemRouting';
import { SHOPS } from '../src/content/economy/shops';

let reg: ReturnType<typeof createContentRegistry>;
let engine: GameEngine;
let saves: SaveManager;

beforeAll(() => { reg = createContentRegistry(); });
beforeEach(() => {
  saves = new SaveManager(new MemoryStorageAdapter(), reg);
  engine = new GameEngine(reg, saves);
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 71 });
});
afterEach(() => { engine.stop(); });

function station() { engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' }); }
function reveal(id: string, before = 0) {
  const cue = reg.nodes.get('prologue_station').textEffects!.find(c => c.id === id)!;
  const entry = engine.store.getState().log.find(e => e.key === cue.textKey)!;
  return engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id,
    visibleChars: entry.text.indexOf(cue.afterText) + cue.afterText.length - before });
}
function openCanteen(balance = 1980) {
  engine.store.mutate(s => {
    s.phase = 'world'; s.locationId = 'campus_canteen';
    s.player.flags.prologue_completed = true; s.player.flags.campus_restored = true;
    s.wallet = { balance, revealed: true };
  });
}

describe('克朗与正文结算', () => {
  it('首次说到克朗才显示余额，刷卡时精确扣一次；提前排入日志不扣款', () => {
    expect(engine.store.getState().wallet).toEqual({ balance: STARTING_KRONER, revealed: false });
    station();
    expect(reveal('wallet', 1)).toBe(false);
    expect(engine.store.getState().wallet!.revealed).toBe(false);
    expect(reveal('wallet')).toBe(true);
    expect(engine.store.getState().wallet).toEqual({ balance: 2100, revealed: true });
    expect(reveal('ticket', 1)).toBe(false);
    expect(engine.store.getState().wallet!.balance).toBe(2100);
    expect(reveal('ticket')).toBe(true);
    expect(reveal('ticket')).toBe(false);
    expect(engine.store.getState().wallet!.balance).toBe(2100 - TRAIN_FARE);
  });

  it('无 UI 快进离开车站补结算；再次进入车站不会二次收钱', () => {
    station();
    engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    expect(engine.store.getState().wallet).toEqual({ balance: 1980, revealed: true });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_station' }]);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    expect(engine.store.getState().wallet!.balance).toBe(1980);
  });

  it.each(['before', 'visible', 'paid'])('%s 阶段保存并读档，继续正文只扣一次', stage => {
    station();
    if (stage !== 'before') reveal('wallet');
    if (stage === 'paid') reveal('ticket');
    const wallet = { ...engine.store.getState().wallet! };
    saves.save('manual_1', engine.store.getState());
    for (let i = 0; i < 2; i++) {
      engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
      expect(engine.store.getState().wallet).toEqual(wallet);
      reveal('wallet'); reveal('ticket');
      expect(engine.store.getState().wallet).toEqual({ balance: 1980, revealed: true });
      saves.save('manual_1', engine.store.getState());
      wallet.balance = 1980; wallet.revealed = true;
    }
  });

  it.each(['before', 'visible', 'paid'])('同版本旧存档缺少钱包，按 %s 阅读位置补齐', stage => {
    station();
    engine.store.mutate(s => {
      delete s.wallet;
      const key = `prologue.node.prologue_station.${stage === 'paid' ? 'p8' : 'p7'}`;
      const entry = s.log.find(e => e.key === key)!;
      s.storyReading = { nodeId: s.locationId, entryId: entry.id,
        visibleChars: stage === 'before' ? 0 : entry.text.length, mapEffectTriggered: false };
    });
    saves.save('old', engine.store.getState());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'old' });
    expect(engine.store.getState().wallet).toEqual({ balance: stage === 'paid' ? 1980 : 2100, revealed: stage !== 'before' });
    reveal('wallet'); reveal('ticket');
    expect(engine.store.getState().wallet).toEqual({ balance: 1980, revealed: true });
  });

  it('已经离开车站的同版本旧存档补齐购票后余额，随后存读档不重置', () => {
    station(); engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    engine.store.mutate(s => { delete s.wallet; s.triggeredOnce = []; });
    saves.save('old', engine.store.getState());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'old' });
    expect(engine.store.getState().wallet).toEqual({ balance: 1980, revealed: true });
    engine.effects.dispatch([{ type: 'modifyMoney', delta: -10 }]);
    saves.save('new', engine.store.getState());
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'new' });
    expect(engine.store.getState().wallet!.balance).toBe(1970);
  });
});

describe('恢复营业后的消费', () => {
  it('食堂购买热餐扣除 3 克朗并交货，存档保留两者', () => {
    openCanteen();
    expect(engine.choiceViews().some(v => v.choice.openPanel === 'shop')).toBe(true);
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(true);
    expect(engine.store.getState().wallet!.balance).toBe(1977);
    expect(engine.store.getState().inventory.hot_meal).toBe(1);
    saves.save('purchase', engine.store.getState());
    engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'purchase' });
    expect(engine.store.getState().wallet!.balance).toBe(1977);
    expect(engine.store.getState().inventory.hot_meal).toBe(1);
  });

  it('余额不足和未知商品不扣钱、不交货、不推进时间', () => {
    openCanteen(2);
    const before = structuredClone(engine.store.getState());
    expect(shopOfferReason(before, reg, 'meal')).toContain('余额不足');
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(false);
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'forged' })).toBe(false);
    expect(engine.store.getState()).toEqual(before);
  });

  it('背包满与同类数量上限都会阻止交易；已有堆叠仍可正常购买', () => {
    openCanteen();
    engine.store.mutate(s => {
      s.inventory = Object.fromEntries(reg.items.all().filter(item => !isPureQuestItem(item) && item.id !== 'hot_meal' && item.id !== 'equip_noah_bag')
        .slice(0, CONTAINER_CAPACITY.inventory).map(item => [item.id, 1]));
      s.inventoryStacks = [];
    });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(false);
    expect(engine.store.getState().wallet!.balance).toBe(1980);
    engine.store.mutate(s => { s.inventory = { hot_meal: reg.items.get('hot_meal').maxStack }; s.inventoryStacks = []; });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(false);
    engine.store.mutate(s => { s.inventory.hot_meal = 1; s.inventoryStacks = []; });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(true);
    expect(engine.store.getState().inventory.hot_meal).toBe(2);
  });

  it('地区未恢复、主线阅读中或地点不符时无法远程购买', () => {
    openCanteen();
    engine.store.mutate(s => { s.player.flags.campus_restored = false; });
    expect(currentShop(engine.store.getState(), reg)).toBeUndefined();
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(false);
    openCanteen();
    engine.store.mutate(s => { s.pendingChoiceText = { nodeId: s.locationId, choiceId: 'some_dialogue' }; });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(false);
    engine.store.mutate(s => { delete s.pendingChoiceText; s.locationId = 'dorm_hub'; });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'meal' })).toBe(false);
    expect(engine.store.getState().wallet!.balance).toBe(1980);
  });

  it('校园商店需要修门，白杨镇集市需要当地恢复', () => {
    openCanteen();
    engine.store.mutate(s => { s.locationId = 'campus_shop'; });
    expect(currentShop(engine.store.getState(), reg)).toBeUndefined();
    engine.store.mutate(s => { s.player.flags.shop_shutter_fixed = true; });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'bread' })).toBe(true);
    expect(engine.store.getState().inventory.bread_loaf).toBe(1);
    engine.store.mutate(s => { s.locationId = 'poplar_market'; });
    expect(currentShop(engine.store.getState(), reg)).toBeUndefined();
    engine.store.mutate(s => { s.player.flags.poplar_restored = true; });
    expect(engine.dispatch({ type: 'BUY_GOODS', offerId: 'milk' })).toBe(true);
    expect(engine.store.getState().wallet!.balance).toBe(1977);
    expect(SHOPS.find(s => s.id === 'canteen')!.offers.find(o => o.id === 'meal')!.price * 3 * 120).toBeLessThan(STARTING_KRONER);
  });
});
