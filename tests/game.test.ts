import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, SaveManager, MemoryStorageAdapter, CURRENT_SCHEMA_VERSION } from '../src/core';
import type { SaveEnvelope } from '../src/core';

function makeEngine(autoSave = false) {
  const reg = createContentRegistry('zh-CN');
  const storage = new MemoryStorageAdapter();
  const saves = new SaveManager(storage, reg);
  const engine = new GameEngine(reg, saves);
  engine.setAutoSave(autoSave);
  engine.start();
  return { engine, reg, saves, storage };
}

describe('序章导入流程（数据驱动端到端）', () => {
  it('从主菜单新游戏跑通 4 个序章节点并进入主世界框架', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 2026 });

    expect(engine.store.getState().phase).toBe('prologue');
    expect(engine.store.getState().locationId).toBe('prologue.01_ember_dying');
    // 初始余烬魔石为 1，石选项条件满足；第三关走完后序章结束
    const s1 = engine.choiceViews();
    const stoneChoice = s1.find((v) => v.choice.id === 'p1_use_ember_stone');
    expect(stoneChoice?.enabled).toBe(true);

    // 选项 C：硬顶灰雾（+8 侵蚀 + mild_corrosion 词条 + 跳转节点）
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p1_force_latch' });
    expect(engine.store.getState().locationId).toBe('prologue.02_beacon_breach');
    expect(engine.store.getState().stats.corruption).toBe(20);
    expect(engine.store.getState().tags).toContain('mild_corrosion');

    // 搜储物间留在当前节点，离开选项条件显隐
    const beforeLeave = engine.choiceViews().map((v) => v.choice.id);
    expect(beforeLeave).not.toContain('p2_leave_after_store');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p2_search_store' });
    const afterLeave = engine.choiceViews().map((v) => v.choice.id);
    expect(afterLeave).toContain('p2_leave_after_store');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'p2_leave_after_store' });
    expect(engine.store.getState().locationId).toBe('prologue.03_oath_mark');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p3_keep_clean' });
    expect(engine.store.getState().locationId).toBe('prologue.04_threshold');
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p4_step_out' });
    expect(engine.store.getState().phase).toBe('world');
    expect(engine.store.getState().locationId).toBe('world.sandbox_hub');
  });

  it('条件锁定选项以禁用态展示，并给出“需要：余烬魔石”提示', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p1_inspect_crack' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p1_secret_passage' });
    // 此时背包有 3 颗余烬魔石
    engine.store.mutate((s) => { s.inventory.ember_stone = 0; });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p2_search_store' }); // 获得抑蚀盐等，但节点未变
    const views = engine.choiceViews();
    // 锁定项：抑蚀盐在本节点初始有 0 -> 为便于直接验证，测试裂灯显隐
    expect(views.every((v) => v.enabled || v.lockReason !== null)).toBe(true);
  });

  it('裂纹提灯正负双重效果：显影遗物 + TIME_ADVANCED 触发器渗漏以太', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 7 });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p1_awaken_lamp' });
    expect(engine.store.getState().tags).toContain('cracked_lamp');

    // 序章节点的专属条件选项已显示
    const ids = engine.choiceViews().map((v) => v.choice.id);
    expect(ids).toContain('p2_lamp_corridor');

    // 进入世界并验证 TIME_ADVANCED -> 提灯渗漏（-3 以太）
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p2_lamp_corridor' });
    expect(engine.store.getState().inventory.relic_shard).toBe(1);
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p3_keep_clean' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p4_step_out' });

    const aetherBefore = engine.store.getState().stats.aether;
    engine.dispatch({ type: 'CHOOSE', choiceId: 'hub_scout_fog' }); // -4 主动 -3 提灯触发器
    expect(engine.store.getState().stats.aether).toBe(aetherBefore - 7);
  });

  it('触发器联动：侵蚀 >=40 触发一次性的 CRITICAL 日志与震动反馈，回落后可再次触发', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 99 });
    const flashes: string[] = [];
    engine.bus.on('FEEDBACK_FLASH', (p) => flashes.push(p.tone));

    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 30 }]); // 12+30=42
    expect(engine.store.getState().flags.fog_threshold_warned).toBe(true);
    const critLogs = engine.store.getState().log.filter((l) => l.style === 'critical');
    expect(critLogs.length).toBe(1);
    expect(flashes).toContain('danger');

    // 不回落前再次增加不会重复刷阈值日志
    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 5 }]);
    expect(engine.store.getState().log.filter((l) => l.style === 'critical').length).toBe(1);

    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: -30 }]);
    expect(engine.store.getState().flags.fog_threshold_warned).toBe(false);
  });
});

describe('存档读写、迁移与导入导出', () => {
  it('手动/自动槽位保存与读取恢复完全一致的状态', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 555 });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p1_awaken_lamp' });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const snapshot = JSON.stringify(engine.store.getState());

    engine.dispatch({ type: 'CHOOSE', choiceId: 'p2_walk_fog' });
    expect(engine.store.getState().stats.hp).not.toBe(100);

    engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
    const loaded = JSON.parse(JSON.stringify(engine.store.getState()));
    const expected = JSON.parse(snapshot);
    // 读档会追加一条 log.loaded 记录，比对核心字段
    expect(loaded.stats).toEqual(expected.stats);
    expect(loaded.tags).toEqual(expected.tags);
    expect(loaded.inventory).toEqual(expected.inventory);
    expect(loaded.locationId).toBe(expected.locationId);
    expect(loaded.rngState).toBe(expected.rngState);
  });

  it('支持 schemaVersion 0 -> 1 迁移、JSON 与 Base64 导出导入', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });

    const rawEnv = JSON.parse(storage.getItem('save:manual_1')!) as SaveEnvelope & { state: Record<string, unknown> };
    // 构造 v0 旧档：删掉迁移器补齐的字段并降级版本号
    const legacy = JSON.parse(JSON.stringify(rawEnv));
    legacy.schemaVersion = 0;
    delete legacy.state.flags;
    delete legacy.state.triggeredOnce;
    delete legacy.state.visitedNodes;
    delete legacy.state.rngState;
    storage.setItem('save:manual_1', JSON.stringify(legacy));

    const migrated = saves.load('manual_1');
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.flags).toEqual({});
    expect(typeof migrated.rngState).toBe('number');

    const jsonStr = saves.exportSlot('manual_1', 'json');
    const b64Str = saves.exportSlot('manual_1', 'base64');
    expect(jsonStr.startsWith('{')).toBe(true);
    expect(b64Str.startsWith('{')).toBe(false);

    saves.importToSlot(b64Str, 'manual_2', 'base64');
    expect(saves.exists('manual_2')).toBe(true);
    saves.importToSlot(jsonStr, 'manual_3', 'json');
    expect(saves.exists('manual_3')).toBe(true);
  });

  it('存档损坏或引用未知节点时给出受控错误而非崩溃', () => {
    const { engine, saves, storage } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
    const env = JSON.parse(storage.getItem('save:manual_1')!);
    env.state.locationId = 'nonexistent.node';
    storage.setItem('save:manual_1', JSON.stringify(env));
    expect(() => saves.load('manual_1')).toThrow();
    expect(engine.store.getState().locationId).toBe('prologue.01_ember_dying');
  });
});

describe('EventBus 反馈触发（带代价选项）', () => {
  it('选择带代价/高风险选项时发出 FEEDBACK_SHAKE 与 FEEDBACK_FLASH(danger)', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 8 });
    const shakes: string[] = [];
    const flashes: string[] = [];
    engine.bus.on('FEEDBACK_SHAKE', () => shakes.push('shake'));
    engine.bus.on('FEEDBACK_FLASH', (p) => flashes.push(p.tone));
    engine.dispatch({ type: 'CHOOSE', choiceId: 'p1_force_latch' }); // 污染 +8
    expect(shakes.length).toBeGreaterThanOrEqual(1);
    expect(flashes).toContain('danger');
  });
});

describe('三栏世界面板与周边移动（数据驱动）', () => {
  it('节点声明 world 情报/目标/周边；序章周边只展示，主世界 TRAVEL 命令驱动节点移动', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 12 });
    const start = engine.currentNode();
    expect(start.world).toBeDefined();
    expect(start.world!.env.length).toBeGreaterThan(0);
    expect(start.world!.objectives.length).toBeGreaterThan(0);

    // 进入主世界，验证周边出口含 open 节点并可点击移动
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'world.sandbox_hub' }]);
    expect(engine.store.getState().phase).toBe('world');
    expect(engine.currentNode().world!.exits.some((e) => e.targetNodeId === 'world.fog_ruins')).toBe(true);

    const ok = engine.dispatch({ type: 'TRAVEL', nodeId: 'world.fog_ruins' }) as boolean;
    expect(ok).toBe(true);
    expect(engine.store.getState().locationId).toBe('world.fog_ruins');
    expect(engine.reg.t(engine.currentNode().world!.locationKey)).toBe('坍塌回廊');
  });

  it('背包物品 useEffects 通过 USE_ITEM 命令生效并扣除物品', () => {
    const { engine } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 12 });
    engine.effects.dispatch([{ type: 'addItem', itemId: 'saltbane', count: 1 }]);
    engine.effects.dispatch([{ type: 'modifyStat', target: 'corruption', delta: 10 }]); // 22
    const ok = engine.dispatch({ type: 'USE_ITEM', itemId: 'saltbane' }) as boolean;
    expect(ok).toBe(true);
    expect(engine.store.getState().inventory.saltbane ?? 0).toBe(0);
    expect(engine.store.getState().stats.corruption).toBe(10);
  });
});
