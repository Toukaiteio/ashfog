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

describe('NPC 定义与好感/伴侣系统', () => {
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
      affection: 15,
      relationship: 'stranger',
      isCompanion: false,
      status: 'normal',
      permanentlyRemoved: false,
      flags: {},
    });
  });

  it('好感阶段阈值：disliked → stranger → acquaintance → friend → close → partner，且 partner 仅限 romanceable', () => {
    expect(relationshipForAffection(-50, true)).toBe('disliked');
    expect(relationshipForAffection(-20, true)).toBe('disliked');
    expect(relationshipForAffection(-19, true)).toBe('stranger');
    expect(relationshipForAffection(-1, true)).toBe('stranger');
    expect(relationshipForAffection(0, true)).toBe('acquaintance');
    expect(relationshipForAffection(29, true)).toBe('acquaintance');
    expect(relationshipForAffection(30, true)).toBe('friend');
    expect(relationshipForAffection(59, true)).toBe('friend');
    expect(relationshipForAffection(60, true)).toBe('close');
    expect(relationshipForAffection(79, true)).toBe('close');
    expect(relationshipForAffection(80, true)).toBe('partner');
    expect(relationshipForAffection(100, false)).toBe('close');
    expect(clampNpcAffection(999)).toBe(100);
    expect(clampNpcAffection(-999)).toBe(-50);
  });

  it('modifyNpcAffection 会夹取 -50~100 并自动更新关系阶段', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'setNpcMet', npcId: 'noah', met: true }]);
    expect(engine.store.getState().npcs.noah.relationship).toBe('acquaintance');

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 15 }]); // 30
    expect(engine.store.getState().npcs.noah).toMatchObject({ affection: 30, relationship: 'friend' });

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 30 }]); // 60
    expect(engine.store.getState().npcs.noah.relationship).toBe('close');

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 20 }]); // 80
    expect(engine.store.getState().npcs.noah).toMatchObject({ affection: 80, relationship: 'partner' });

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', set: 999 }]);
    expect(engine.store.getState().npcs.noah.affection).toBe(100);

    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', set: -999 }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ affection: -50, relationship: 'disliked' });
  });

  it('未结识时好感变化不改变关系；setNpcCompanion 会标记已结识；失联/死亡自动解除同行', () => {
    const { engine } = makeEngine();
    engine.effects.dispatch([{ type: 'modifyNpcAffection', npcId: 'noah', delta: 50 }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({
      met: false,
      affection: 65,
      relationship: 'stranger',
    });

    engine.effects.dispatch([{ type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({
      met: true,
      isCompanion: true,
      relationship: 'close',
    });

    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'injured' }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ status: 'injured', isCompanion: true });

    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'missing' }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ status: 'missing', isCompanion: false });

    engine.effects.dispatch([{ type: 'setNpcCompanion', npcId: 'noah', isCompanion: true }]);
    engine.effects.dispatch([{ type: 'setNpcStatus', npcId: 'noah', status: 'dead' }]);
    expect(engine.store.getState().npcs.noah).toMatchObject({ status: 'dead', isCompanion: false });
  });

  it('非 romanceable 的 NPC 即使高好感也不会进入 partner 阶段', () => {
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
      affection: 100,
      relationship: 'close',
    });
  });

  it('关系 HUD 只展示已结识 NPC：失联为暗锈红 danger，同伴为暗苔绿 safe，未结识时返回空', () => {
    const { engine, reg } = makeEngine();
    expect(renderNpcRowsHtml(reg, engine.store.getState())).toBe('');

    engine.effects.dispatch([{ type: 'setNpcMet', npcId: 'noah', met: true }]);
    let html = renderNpcRowsHtml(reg, engine.store.getState());
    expect(html).toContain('诺亚');
    expect(html).toContain('认识');
    expect(html).toContain('好感 15');
    expect(html).toContain('tone-neutral');
    expect(html).not.toContain('失联');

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
    expect(state.player.flags).toEqual({ story_flag: 'yes' });
    expect(state.flags).toEqual({ world_flag: 2 });
    expect(state.unlockedHud.npc).toBe(true);
    expect(state.unlockedHud.survival).toBe(true);
    expect(state.unlockedHud.time).toBe(true);
    expect(state.unlockedHud.map).toBe(false);
    expect(unlocks).toEqual([['npc', 'survival'], ['time']]);
  });
});
