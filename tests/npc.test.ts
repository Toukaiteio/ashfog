import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import {
  GameEngine,
  MemoryStorageAdapter,
  SaveManager,
  clampNpcAffection,
  relationshipForAffection,
} from '../src/core';
import type { NpcDefinition } from '../src/core';
import { renderNpcRowsHtml } from '../src/ui/npcView';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  engine.dispatch({ type: 'NEW_GAME', seed: 1 });
  return { engine, reg };
}

describe('NPC 定义与单向态度阶段系统', () => {
  it('诺亚配置为特殊同性可攻略角色，初始未结识、不同行、状态正常', () => {
    const reg = createContentRegistry('zh-CN');
    const noah = reg.npcs.get('noah');
    expect(noah).toMatchObject({
      id: 'noah',
      name: '诺亚',
      gender: 'male',
      romanceable: true,
      initialAffection: 15,
      descriptionKey: 'npc.noah.desc',
    });
    expect(reg.t(noah.descriptionKey)).not.toContain('[missing:');

    const { engine } = makeEngine();
    expect(engine.store.getState().npcs.noah).toEqual({
      id: 'noah',
      met: false,
      attitude: 15,
      attitudeStage: 'friend',
      unlockedCaps: { cap_friend_60: false, cap_like_95: false },
      affection: 15,
      relationship: 'friend',
      isCompanion: false,
      status: 'normal',
      permanentlyRemoved: false,
      flags: {},
    });
  });

  it('态度阶段阈值（纯数值区间）：朋友 0~59 → 朋友之上 60~69 → 喜欢 70~94 → 爱慕 95~100', () => {
    expect(relationshipForAffection(0, true)).toBe('friend');
    expect(relationshipForAffection(59, true)).toBe('friend');
    expect(relationshipForAffection(60, true)).toBe('above_friend');
    expect(relationshipForAffection(69, true)).toBe('above_friend');
    expect(relationshipForAffection(70, true)).toBe('like');
    expect(relationshipForAffection(94, true)).toBe('like');
    expect(relationshipForAffection(95, true)).toBe('adore');
    expect(relationshipForAffection(100, true)).toBe('adore');
    expect(clampNpcAffection(999)).toBe(100);
    expect(clampNpcAffection(-999)).toBe(0);
  });

  it('modifyNpcAffection 走态度系统：6 阶上限锁、倍率与 0~100 截断', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'setNpcMet', npcId: 'noah', met: true }]);
    expect(engine.store.getState().npcs.noah.relationship).toBe('friend');

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 15 }]); // 30
    expect(engine.store.getState().npcs.noah).toMatchObject({ attitude: 30, affection: 30, relationship: 'friend' });

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 30 }]); // 锁在 60
    expect(engine.store.getState().npcs.noah).toMatchObject({
      attitude: 60,
      affection: 60,
      relationship: 'friend',
      unlockedCaps: { cap_friend_60: false, cap_like_95: false },
    });

    // 仅解锁 cap_friend_60（绝不顺延解锁 cap_like_95）
    expect(engine.unlockNpcCap('noah', 'cap_friend_60')).toBe(true);
    expect(engine.store.getState().npcs.noah.unlockedCaps).toEqual({
      cap_friend_60: true,
      cap_like_95: false,
    });
    expect(engine.store.getState().npcs.noah.relationship).toBe('above_friend');

    // 朋友之上阶段增益 +15%：60 + 10 * 1.15 = 71.5
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 10 }]);
    expect(engine.store.getState().npcs.noah.attitude).toBeCloseTo(71.5, 4);
    expect(engine.store.getState().npcs.noah.affection).toBe(71);
    expect(engine.store.getState().npcs.noah.relationship).toBe('like');

    // 未解锁 cap_like_95 时封顶 95 且停留在 like
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 500 }]);
    expect(engine.store.getState().npcs.noah.attitude).toBe(95);
    expect(engine.store.getState().npcs.noah.relationship).toBe('like');

    // 解锁 cap_like_95 后进入爱慕，上限 100
    expect(engine.unlockNpcCap('noah', 'cap_like_95')).toBe(true);
    expect(engine.store.getState().npcs.noah.relationship).toBe('adore');
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 50 }]);
    expect(engine.store.getState().npcs.noah.attitude).toBe(100);

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', set: -999 }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ attitude: 0, affection: 0, relationship: 'friend' });
  });

  it('未结识时态度仍按上限锁结算；setNpcCompanion 会标记已结识；失联/死亡自动解除同行', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 50 }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({
      met: false,
      attitude: 60,
      affection: 60,
      relationship: 'friend',
    });

    engine.effects.dispatch([{ type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({
      met: true,
      isCompanion: true,
      relationship: 'friend',
    });

    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'injured' }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ status: 'injured', isCompanion: true });

    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'missing' }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ status: 'missing', isCompanion: false });

    engine.effects.dispatch([{ type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }]);
    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'dead' }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ status: 'dead', isCompanion: false });
  });

  it('上限锁适用于全部 NPC：未解锁时高初始值也截断在 60，依次解锁后进入更高阶段', () => {
    const reg = createContentRegistry('zh-CN');
    const friend: NpcDefinition = {
      id: 'test_friend',
      name: '测试同伴',
      gender: 'female',
      romanceable: false,
      initialAffection: 50,
      descriptionKey: 'npc.noah.desc',
    };
    reg.npcs.register(friend);
    const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
    engine.setAutoSave(false);
    engine.start();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.effects.dispatch([
      { type: 'setNpcMet', npcId: 'test_friend', met: true },
      { type: 'modifyNpcAffection', npcId: 'test_friend', delta: 50 },
    ]);
    expect(engine.store.getState().npcs.test_friend).toMatchObject({
      attitude: 60,
      affection: 60,
      relationship: 'friend',
    });
    engine.unlockNpcCap('test_friend', 'cap_friend_60');
    engine.unlockNpcCap('test_friend', 'cap_like_95');
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'test_friend', delta: 500 }]);
    expect(engine.store.getState().npcs.test_friend).toMatchObject({
      attitude: 100,
      affection: 100,
      relationship: 'adore',
    });
  });

  it('关系 HUD 以阶段标签与当前数值展示已结识 NPC（不显示前缀与上限）：冻结/同伴状态色与阶段进度、上限锁', () => {
    const { engine, reg } = makeEngine();
    expect(renderNpcRowsHtml(reg, engine.store.getState())).toBe('');

    engine.effects.dispatch([{ type: 'setNpcMet', npcId: 'noah', met: true }]);
    let html = renderNpcRowsHtml(reg, engine.store.getState());
    expect(html).toContain('诺亚');
    expect(html).toContain('<span class="att-stage">陌生</span>');
    expect(html).toContain('<span class="att-value">15</span>');
    expect(html).not.toContain('对你的态度 ·');
    expect(html).not.toContain('15 /');
    expect(html).toContain('tone-neutral');
    expect(html).not.toContain('失联');
    expect(html).not.toContain('好感');

    engine.effects.dispatch([{ type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }]);
    html = renderNpcRowsHtml(reg, engine.store.getState());
    expect(html).toContain('同行');
    expect(html).toContain('tone-safe');

    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'missing' }]);
    html = renderNpcRowsHtml(reg, engine.store.getState());
    expect(html).toContain('失联');
    expect(html).toContain('tone-danger');
    expect(html).not.toContain('同行');
  });

  it('setFlag 默认写入 player.flags；scope=world 写入全局 flags；unlockHudModules 只对新解锁模块触发一次事件', () => {
    const { engine } = makeEngine();
    const unlocks: string[][] = [];
    engine.bus.on('HUD_MODULES_UNLOCKED', ({ modules }) => unlocks.push(modules));

    engine.effects.dispatch([
      { type: 'setFlag', key: 'story_flag', value: 'yes' },
      { type: 'setFlag', key: 'world_flag', value: 2, scope: 'world' },
      { type: 'unlockHudModules', modules: ['npc', 'survival'] },
      { type: 'unlockHudModules', modules: ['npc', 'time'] },
    ]);
    const state = engine.store.getState();
    expect(state.player.flags).toMatchObject({ story_flag: 'yes' });
    expect(state.flags).toEqual({ world_flag: 2 });
    expect(state.unlockedHud.npc).toBe(true);
    expect(state.unlockedHud.survival).toBe(true);
    expect(state.unlockedHud.time).toBe(true);
    expect(state.unlockedHud.map).toBe(false);
    expect(unlocks).toEqual([['npc', 'survival'], ['time']]);
  });
});
