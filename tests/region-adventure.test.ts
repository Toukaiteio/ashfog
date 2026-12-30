import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { buildDeckV2 } from '../src/core/systems/deckEngineV2';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 33 });
  engine.store.mutate((s) => {
    s.phase = 'world';
    s.locationId = 'dorm_hub';
    s.time = 12 * 60;
    s.stats.aether = 30;
  });
  return engine;
}

function outskirts(currentCardId: string, ...queue: string[]) {
  const engine = makeEngine();
  engine.store.mutate((s) => {
    s.locationId = 'dorm_outskirts';
    s.learnedSpells.push('glimmer_scout');
    s.exploreDeckV2 = {
      ...buildDeckV2('dorm_outskirts', s, () => 0, 'normal'),
      currentCardId, queue, total: queue.length + 1,
    };
  });
  const state = () => engine.store.getState();
  const deck = () => state().exploreDeckV2!;
  const choose = (choiceId: string) => engine.dispatch({ type: 'EXPLORE_V2_CHOOSE', choiceId });
  const scout = () => engine.dispatch({ type: 'EXPLORE_V2_SCOUT' });
  const advance = (expectedId: string) => {
    expect(engine.dispatch({ type: 'EXPLORE_V2_ADVANCE' })).toBe(true);
    expect(deck().currentCardId).toBe(expectedId);
  };
  const reload = () => {
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    engine.store.mutate((s) => { s.exploreDeckV2 = null; });
    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
  };
  return { engine, state, deck, choose, scout, advance, reload };
}

describe('区域冒险', () => {
  it('侦察限区域结算，读档不重复扣费；魔力收束使 4 点魔力足够探路', () => {
    const { engine, state, deck, choose, scout, advance, reload } = outskirts('os_shed_wall', 'os_bite_marks', 'common_fog_wall');
    expect(scout()).toBe(false);
    expect(choose('observe')).toBe(true);
    engine.store.mutate((s) => { s.exploreDeckV2!.mode = 'foothold'; });
    expect(scout()).toBe(false);
    engine.store.mutate((s) => { s.exploreDeckV2!.mode = 'region'; });
    expect(scout()).toBe(true);
    reload();
    expect(deck().ahead).toEqual({ cardId: 'os_bite_marks', source: 'scout', cost: 6 });
    expect(scout()).toBe(false);
    expect(state().stats.aether).toBe(24);

    advance('os_bite_marks');
    expect(deck().ahead).toBeUndefined();
    expect(choose('inspect')).toBe(true);
    engine.store.mutate((s) => { s.stats.aether = 4; });
    expect(scout()).toBe(false);
    engine.store.mutate((s) => { s.playerTraits = ['mana_focus']; });
    expect(scout()).toBe(true);
    expect(deck().ahead).toEqual({ cardId: 'common_fog_wall', source: 'scout', cost: 4 });
    expect(state().stats.aether).toBe(0);
  });

  it.each([
    { hour: 22, modifier: 'normal' },
    { hour: 12, modifier: 'dense_fog' },
  ] as const)('室外 $hour 时、$modifier：每趟仅首次侦察免费，读档不重置', ({ hour, modifier }) => {
    const { engine, state, deck, choose, scout, advance, reload } = outskirts('os_shed_wall', 'os_bite_marks', 'common_fog_wall');
    engine.store.mutate((s) => {
      s.time = hour * 60;
      s.exploreDeckV2!.dayModifier = modifier;
    });
    expect(choose('observe')).toBe(true);
    expect(scout()).toBe(true);
    reload();
    expect(deck().mistGuideUsed).toBe(true);
    expect(deck().ahead).toEqual({ cardId: 'os_bite_marks', source: 'scout', cost: 0 });
    expect(state().stats.aether).toBe(30);
    advance('os_bite_marks');
    expect(choose('inspect')).toBe(true);
    expect(scout()).toBe(true);
    expect(state().stats.aether).toBe(24);
  });

  it('旧提灯浅拾 3 分钟仅得一块碎屑，结算达到 75% 即预警，下一次危险不再预警', () => {
    const { engine, state, deck, choose, scout, advance, reload } = outskirts('os_lamp_pile', 'os_bite_marks', 'common_fog_wall');
    engine.store.mutate((s) => { s.regionIntel.dorm_outskirts.exploration = 67; });
    expect(choose('skim')).toBe(true);
    expect(deck().actionResult).toMatchObject({ minutes: 3, explorationAfter: 75 });
    expect(deck().actionResult?.itemChanges).toEqual({ stone_shard: 1 });
    reload();
    expect(deck().warningUsed).toBe(true);
    expect(deck().ahead).toEqual({ cardId: 'os_bite_marks', source: 'warning', cost: 0 });
    expect(scout()).toBe(false);
    expect(state().stats.aether).toBe(30);
    advance('os_bite_marks');
    expect(choose('take_shortcut')).toBe(false);
    expect(choose('inspect')).toBe(true);
    expect(deck().ahead).toBeUndefined();
  });

  it('满探索可花 3 分钟绕过普通危险，无收益且读档后本趟不能再绕行', () => {
    const { engine, state, deck, choose, advance, reload } = outskirts('common_fog_wall', 'os_bite_marks');
    engine.store.mutate((s) => { s.regionIntel.dorm_outskirts.exploration = 100; });
    const choices = () => engine.deckEngineV2.visibleChoices().map((c) => c.id);
    expect(choices()).toContain('take_shortcut');
    expect(choose('take_shortcut')).toBe(true);
    expect(deck().actionResult).toMatchObject({ minutes: 3, explorationBefore: 100, explorationAfter: 100 });
    expect(deck().actionResult?.itemChanges).toEqual({});
    expect(state().combat).toBeNull();
    reload();
    expect(deck().shortcutUsed).toBe(true);
    advance('os_bite_marks');
    expect(choices()).not.toContain('take_shortcut');
    expect(choose('take_shortcut')).toBe(false);
  });

  it('拆灯立即引来野犬，地标、隐藏遭遇、尾卡均不能绕行；手持加固短杖可安静撬灯', () => {
    const dig = outskirts('os_lamp_pile', 'os_tail_cache');
    dig.engine.store.mutate((s) => { s.regionIntel.dorm_outskirts.exploration = 100; });
    expect(dig.choose('take_shortcut')).toBe(false);
    expect(dig.choose('dig')).toBe(true);
    expect(dig.deck().ahead).toBeUndefined();
    expect(dig.scout()).toBe(false);
    dig.advance('os_lamp_hounds');
    expect(dig.choose('take_shortcut')).toBe(false);
    expect(dig.choose('detour')).toBe(true);
    dig.advance('os_tail_cache');
    expect(dig.choose('take_shortcut')).toBe(false);

    const lever = outskirts('os_lamp_pile', 'os_tail_cache');
    expect(lever.choose('lever')).toBe(false);
    lever.engine.store.mutate((s) => {
      s.equipment.hand = { itemId: 'reinforced_stick', durability: 80, maxDurability: 80 };
    });
    expect(lever.choose('lever')).toBe(true);
    lever.advance('os_tail_cache');
  });

  it('拔光后两种采草事件共用三天冷却；分享只需隔天再采并立即接上纸袋事件', () => {
    const pull = outskirts('os_herb_patch');
    pull.engine.store.mutate((s) => { s.time += 1440; s.player.flags.lina_known = true; });
    expect(pull.choose('pull_all')).toBe(true);
    expect(pull.state().player.flags.os_herbs_ready_day).toBe(5); // 第 2 天采，第 5 天恢复
    // 固定抽取区间两端，覆盖花坛和莉娜两张采集卡；不依赖其他卡的顺序。
    const cardsAt = (time: number) => [0, 0.999].flatMap((roll) => {
      const d = buildDeckV2('dorm_outskirts', { ...pull.state(), time }, () => roll, 'normal');
      return [d.currentCardId, ...d.queue];
    });
    const before = cardsAt(4 * 1440 - 1);
    const ready = cardsAt(4 * 1440);
    for (const id of ['os_herb_patch', 'os_lina_supply_run']) {
      expect(before).not.toContain(id);
      expect(ready).toContain(id);
    }

    const share = outskirts('os_herb_patch', 'os_tail_cache');
    expect(share.choose('share')).toBe(true);
    expect(share.state().player.flags.os_herbs_ready_day).toBe(2);
    share.advance('os_herb_share');
  });

  it('门廊和油纸包拼齐夜巡残页，未开暗格就撤离则下趟优先，开过不再出现', () => {
    const { engine, deck, choose, advance } = outskirts('os_porch_note', 'os_tail_cache');
    const revisit = () => {
      expect(engine.dispatch({ type: 'EXPLORE_V2_RETREAT' })).toBe(true);
      engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_outskirts' }]);
      engine.deckEngineV2.enterRegion('dorm_outskirts');
    };
    expect(choose('read')).toBe(true);
    advance('os_tail_cache');
    expect(choose('open')).toBe(true);
    expect(deck().queue).toEqual(['hidden_guard_stash']);
    revisit();
    expect(deck().currentCardId).toBe('hidden_guard_stash');
    expect(choose('open')).toBe(true);
    revisit();
    expect([deck().currentCardId, ...deck().queue]).not.toContain('hidden_guard_stash');
  });

  it('房间入口命令仅允许从大厅进入挂牌分区，移动耗时但不自动发牌', () => {
    const engine = makeEngine();
    engine.store.mutate((s) => { s.player.flags.prologue_completed = true; });
    const open = (regionId: string) => engine.dispatch({ type: 'OPEN_EXPLORE_REGION', regionId });
    expect(open('water_room')).toBe(false);
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    expect(open('dorm_outskirts')).toBe(false);
    const before = engine.store.getState().time;
    expect(open('water_room')).toBe(true);
    expect(engine.store.getState().locationId).toBe('region_water_room');
    expect(engine.store.getState().time).toBe(before + 3);
    expect(engine.store.getState().exploreDeckV2).toBeNull();
    engine.deckEngineV2.enterRegion('water_room');
    expect(engine.store.getState().exploreDeckV2?.regionId).toBe('water_room');
  });
});
