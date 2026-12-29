import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';

function makeWakeEngine(locationId: string, withBag: boolean) {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 51 });
  engine.store.mutate((s) => {
    s.locationId = locationId;
    s.phase = 'world';
    s.npcs.noah.status = 'coma';
    s.npcs.noah.isCompanion = false;
    s.noahCorruption = 12;
    s.quests.side_care_noah = { status: 'active', acceptedAt: s.time };
    if (withBag) {
      s.equipment.backpack = { itemId: 'equip_noah_bag', durability: 100, maxDurability: 100 };
    }
  });
  engine.simulation.tryAutoWake();
  return { engine, reg };
}

describe('诺亚寝室自动苏醒', () => {
  it('只在寝室触发；装备诺亚的包时追加对应段落，不再提及丢失的小布包', () => {
    const outside = makeWakeEngine('exile_drain_room', true);
    expect(outside.engine.store.getState().npcs.noah.status).toBe('coma');
    expect(outside.engine.store.getState().log.some((l) => l.key === 'dorm.dorm_hub.wake_1')).toBe(false);

    const { engine } = makeWakeEngine('dorm_hub', true);
    const s = engine.store.getState();
    expect(s.npcs.noah.status).toBe('normal');
    expect(s.npcs.noah.isCompanion).toBe(true);
    expect(s.player.flags.noah_awake).toBe(true);
    expect(s.player.flags.noah_ready_to_wake).toBe(false);
    expect(s.quests.side_care_noah.status).toBe('completed');
    expect(s.quests.npc_noah_notes.status).toBe('active');
    expect(s.log.some((l) => l.key === 'dorm.dorm_hub.wake_1')).toBe(true);
    expect(s.log.some((l) => l.key === 'dorm.dorm_hub.wake_bag_1')).toBe(true);
    expect(s.log.at(-1)?.key).toBe('dorm.dorm_hub.wake_after');
    expect(s.log.map((l) => l.text).join('')).not.toContain('小布包');
  });

  it('未装备诺亚的包时不追加背包段落', () => {
    const { engine } = makeWakeEngine('dorm_hub', false);
    const s = engine.store.getState();
    expect(s.npcs.noah.status).toBe('normal');
    expect(s.log.some((l) => l.key === 'dorm.dorm_hub.wake_bag_1')).toBe(false);
    expect(s.log.at(-1)?.key).toBe('dorm.dorm_hub.wake_after');
  });
});
