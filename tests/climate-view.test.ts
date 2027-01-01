import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { GameEngine, LAMP_SHELTER_BUFF_ID, MemoryStorageAdapter, SaveManager, type GameState } from '../src/core';
import {
  ClimateStageReminders, getClimateDetailFields, renderClimateDetailHtml, renderClimateStatusHtml, renderClimateTopbarHtml,
} from '../src/ui/climateView';
import { renderBuffBarHtml } from '../src/ui/hudExtras';

const reg = createContentRegistry('zh-CN');
const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));

/** 呈现快照与引擎中的实时状态分离，覆盖桌面与移动端共用的显示路径。 */
function presented(temperature = 36.6): GameState {
  const state = structuredClone<GameState>(engine.store.getState());
  state.phase = 'world';
  state.player.flags.prologue_completed = true;
  state.unlockedHud.environment = true;
  state.unlockedHud.survival = true;
  state.locationId = 'dorm_outskirts';
  state.time = 12 * 60;
  state.climate.bodyTemperatureC = temperature;
  state.buffs = [];
  return state;
}

describe('气候顶栏和体温详情', () => {
  it('序章和环境模块解锁前隐藏；正常时只在详情显示体温', () => {
    const s = presented();
    s.player.flags.prologue_completed = false;
    expect(renderClimateTopbarHtml(reg, s)).toBe('');
    expect(renderClimateDetailHtml(reg, s)).toBe('');
    s.player.flags.prologue_completed = true;
    s.unlockedHud.environment = false;
    expect(renderClimateTopbarHtml(reg, s)).toBe('');
    s.unlockedHud.environment = true;
    expect(renderClimateTopbarHtml(reg, s)).toMatch(/^(晴间多云|阴天|小雨|有风) · \d+°C$/);
    expect(renderClimateStatusHtml(reg, s)).toBe('');
    expect(renderClimateDetailHtml(reg, s)).toContain('36.6°C');
    s.phase = 'prologue';
    expect(renderClimateTopbarHtml(reg, s)).toBe('');
  });

  it.each([
    { temperature: 36.3, name: '发冷', effect: '无惩罚' },
    { temperature: 36.0, name: '受寒', effect: '-5%' },
    { temperature: 35.7, name: '明显受寒', effect: '-10%' },
  ])('$name 使用名称标签，详情与实际伤害倍率一致，不创建 Buff', ({ temperature, name, effect }) => {
    const s = presented(temperature);
    delete s.equipment.bottom;
    const before = structuredClone(s);
    const chip = renderClimateStatusHtml(reg, s);
    expect(chip).toContain(`>${name}</span>`);
    expect(chip).not.toMatch(/data-buff-id|buff-rem|°C|<svg|%/);
    const bar = renderBuffBarHtml(engine, s);
    expect(bar).toContain(chip);
    expect(bar).not.toContain('data-buff-id');
    const fields = getClimateDetailFields(reg, s);
    expect(fields).toContainEqual({ id: 'damage_modifier', label: '造成的伤害', value: effect });
    expect(fields.find((field) => field.id === 'missing_areas')?.value).toBe('腿部');
    expect(fields.find((field) => field.id === 'body_temperature')?.value).toBe(`${temperature.toFixed(1)}°C`);
    expect(renderClimateDetailHtml(reg, s)).not.toMatch(/data-codex-id|buff-remaining|\[missing:/);
    expect(s).toEqual(before);
    s.unlockedHud.survival = false;
    expect(renderClimateStatusHtml(reg, s)).toBe('');
  });

  it('室内同时列出室外气温，状态栏只读取传入快照的体温和灯油', () => {
    const s = presented(35.9);
    s.locationId = 'dorm_hub';
    s.buffs = [{ id: LAMP_SHELTER_BUFF_ID, appliedAt: s.time }];
    s.dormLampFuelHours = 0.25;
    const html = renderBuffBarHtml(engine, s);
    expect(html).toContain('剩余 15m');
    expect(html).toContain('受寒');
    expect(renderClimateDetailHtml(reg, s)).toContain('室外温度');
    s.locationId = 'region_rooftop';
    expect(renderClimateDetailHtml(reg, s)).not.toContain('室外温度');
  });
});

describe('体温状态提醒', () => {
  it('同一行动只提示最终档位，体温在同档内变化不重复提醒', async () => {
    const messages: string[] = [];
    const reminders = new ClimateStageReminders(reg, (text) => messages.push(text));
    reminders.sync(presented());
    reminders.sync(presented(36.2));
    reminders.sync(presented(35.9));
    await Promise.resolve();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('受寒');
    expect(messages[0]).toContain('-5%');
    reminders.sync(presented(35.8));
    await Promise.resolve();
    expect(messages).toHaveLength(1);
    reminders.sync(presented());
    await Promise.resolve();
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain('正常');
  });

  it('读档、取消播放和切换周目丢弃旧提醒，新基线仍能正常触发', async () => {
    const messages: string[] = [];
    const reminders = new ClimateStageReminders(reg, (text) => messages.push(text));
    reminders.sync(presented());
    reminders.sync(presented(36.2));
    reminders.sync(presented(35.9), true);
    await Promise.resolve();
    reminders.sync(presented(35.6));
    reminders.reset();
    await Promise.resolve();
    reminders.sync(presented());
    reminders.sync(presented(36.2));
    const next = presented(35.6);
    next.runId = 'other_run';
    reminders.sync(next);
    await Promise.resolve();
    expect(messages).toEqual([]);
    next.climate.bodyTemperatureC = 36.6;
    reminders.sync(next);
    await Promise.resolve();
    expect(messages).toHaveLength(1);
  });
});
