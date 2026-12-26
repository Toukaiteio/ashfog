import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, SaveManager, MemoryStorageAdapter, LAMP_SHELTER_BUFF_ID } from '../src/core';
import { renderBuffBarHtml, getBuffRemainingHours, formatBuffRemainingShort } from '../src/ui/hudExtras';

function makeEngine() {
  const reg = createContentRegistry('zh-CN');
  const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
  engine.setAutoSave(false);
  engine.start();
  return { engine, reg };
}

describe('Buff 栏与 Buff 词条联动', () => {
  it('每个注册的 Buff 定义都关联一个真实存在的图鉴词条，addBuff 时自动解锁词条', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 5 });
    expect(reg.buffs.all().length).toBeGreaterThan(0);
    for (const b of reg.buffs.all()) {
      expect(reg.glossary.has(b.glossaryId), `Buff ${b.id} 缺少词条 ${b.glossaryId}`).toBe(true);
      expect(reg.t(b.nameKey)).toBeTruthy();
      expect(reg.t(b.descKey)).toBeTruthy();
    }
    engine.effects.dispatch([{ type: 'addBuff', buffId: 'lamp_shelter' }]);
    expect(engine.store.getState().buffs.some((b) => b.id === 'lamp_shelter')).toBe(true);
    expect(engine.store.getState().codex.entries['term:lamp_shelter']).toBeDefined();
  });

  it('>=24h 只显示名字不带图标和边框标签；<24h 才出现小字时间组件；离开庇护区不显示失效假标签', () => {
    const { engine, reg } = makeEngine();
    engine.dispatch({ type: 'NEW_GAME', seed: 5 });
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hub' }]);
    engine.store.mutate((s) => { s.dormLampFuelHours = 72; });
    engine.simulation.syncLampBuffs();

    const html72 = renderBuffBarHtml(engine);
    expect(html72).toContain('魔石灯庇护');
    expect(html72).not.toContain('72h');
    expect(html72).not.toContain('buff-rem');
    expect(html72).not.toContain('<svg');
    expect(html72).not.toContain('icon');
    expect(html72).toContain('<button type="button" class="buff-tag"');

    // 剩余 23.5h -> 显示小字剩余时间组件
    engine.store.mutate((s) => { s.dormLampFuelHours = 23.5; });
    const html23 = renderBuffBarHtml(engine);
    expect(html23).toContain('buff-rem');
    expect(html23).toContain('魔石灯庇护');
    expect(html23).toContain('剩余 23h 30m');
    expect(getBuffRemainingHours(engine, LAMP_SHELTER_BUFF_ID)).toBeCloseTo(23.5);

    // 剩余不足 1h -> 只显示分钟
    expect(formatBuffRemainingShort(reg, 0.25)).toBe('剩余 15m');

    // 离开宿舍 -> buff 移除，标签为空（不再显示“已失效”的占位标签）
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_hall' }]);
    engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'dorm_outskirts' }]);
    engine.simulation.syncLampBuffs();
    expect(renderBuffBarHtml(engine)).toBe('');
  });
});
