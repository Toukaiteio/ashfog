import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { canShowPersistentWorldMap } from '../src/core/systems/worldMap';
import { mapSceneContent } from '../src/ui/MapSceneStage';

describe('地图的剧情替代场景', () => {
  it('未配置专属场景时仅显示当前地点，不提前抽取正文或后续目标', () => {
    const reg = createContentRegistry('zh-CN');
    const train = reg.nodes.get('prologue_train');
    const fallback = { ...train, mapScene: undefined };
    expect(mapSceneContent(reg, fallback)).toEqual({
      kind: 'scene', title: reg.t(train.world!.locationKey),
    });
    expect(mapSceneContent(reg, { ...fallback, world: undefined })).toEqual({
      kind: 'scene', title: reg.t(train.titleKey),
    });
  });

  it('列车节点直接读档仍显示旅途场景，下车后恢复可操作地图', () => {
    const reg = createContentRegistry('zh-CN');
    const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
    engine.setAutoSave(false);
    engine.start();
    try {
      engine.dispatch({ type: 'NEW_GAME', seed: 7 });
      engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_train' }]);
      const scene = mapSceneContent(reg, engine.currentNode());
      expect(scene).toEqual({ kind: 'journey', title: '列车行进中' });
      engine.saves.save('manual_1', engine.store.getState());
      engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_dorm_meet' }]);
      expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(true);
      engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
      expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(false);
      expect(mapSceneContent(reg, engine.currentNode())).toEqual(scene);
      engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'prologue_dorm_meet' }]);
      expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(true);
    } finally {
      engine.stop();
    }
  });
});
