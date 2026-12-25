import { describe, expect, it } from 'vitest';
import { I18n } from '../src/core/i18n';
import type { LocaleTree } from '../src/core/i18n';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { createContentRegistry } from '../src/content';
import {
  flattenLocaleTree,
  registerLocaleModules,
  resolveLocaleModulePath,
} from '../src/content/locales/loader';

function makeI18n(dev = true) {
  const warnings: string[] = [];
  const i18n = new I18n({ dev, warn: (message) => warnings.push(message) });
  return { i18n, warnings };
}

describe('i18n 模块化自动加载', () => {
  it('按文件路径推导命名空间：items -> item.*、ui -> ui.*、events/<name> -> <name>.*', () => {
    expect(resolveLocaleModulePath('./zh-CN/ui.ts')).toMatchObject({ locale: 'zh-CN', namespace: 'ui', source: 'ui.ts' });
    expect(resolveLocaleModulePath('./zh-CN/stats.ts')).toMatchObject({ namespace: 'stat', source: 'stats.ts' });
    expect(resolveLocaleModulePath('./zh-CN/items.ts')).toMatchObject({ namespace: 'item', source: 'items.ts' });
    expect(resolveLocaleModulePath('./zh-CN/world.ts')).toMatchObject({ namespace: 'world', source: 'world.ts' });
    expect(resolveLocaleModulePath('./zh-CN/events/prologue.ts')).toMatchObject({
      locale: 'zh-CN',
      namespace: 'prologue',
      source: 'events/prologue.ts',
    });
  });

  it('未来只需在 events/ 下新建文件，t(\'文件名.键名\') 即可读取，无需修改任何注册表', () => {
    const { i18n, warnings } = makeI18n();
    const oldTower: LocaleTree = {
      title: '旧塔',
      intro: '塔门半开着，里面没有灯光。',
      node: { old_tower_01: { c_enter: '走进旧塔' } },
    };

    registerLocaleModules(i18n, [
      { path: './zh-CN/items.ts', tree: { ember_stone: { name: '魔法石' } } },
      { path: './zh-CN/ui.ts', tree: { menu: { new_game: '开始新游戏' } } },
      { path: './zh-CN/events/prologue.ts', tree: { node: { title: '第一章：驿站' } } },
      { path: './zh-CN/events/old_tower.ts', tree: oldTower },
    ]);

    expect(i18n.t('item.ember_stone.name')).toBe('魔法石');
    expect(i18n.t('ui.menu.new_game')).toBe('开始新游戏');
    expect(i18n.t('prologue.node.title')).toBe('第一章：驿站');
    expect(i18n.t('old_tower.title')).toBe('旧塔');
    expect(i18n.t('old_tower.intro')).toBe('塔门半开着，里面没有灯光。');
    expect(i18n.t('old_tower.node.old_tower_01.c_enter')).toBe('走进旧塔');
    expect(warnings).toEqual([]);
  });

  it('嵌套文案树按命名空间拍平，叶子值非字符串时明确报错', () => {
    expect(flattenLocaleTree({ node: { title: '第一章', p1: '正文' } }, 'prologue')).toEqual({
      'prologue.node.title': '第一章',
      'prologue.node.p1': '正文',
    });
    expect(() => flattenLocaleTree({ bad: 1 } as unknown as LocaleTree, 'x')).toThrow(/文案值必须是字符串或嵌套对象/);
  });
});

describe('i18n 开发期防错', () => {
  it('不同文件出现重复完整 key 时输出明确警告，并保留先注册的值', () => {
    const { i18n, warnings } = makeI18n();
    registerLocaleModules(i18n, [
      { path: './zh-CN/events/old_tower.ts', tree: { title: '旧塔' } },
      { path: './zh-CN/regions/old_tower.ts', tree: { title: '被覆盖的旧塔' } },
    ]);

    expect(i18n.t('old_tower.title')).toBe('旧塔');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('old_tower.title');
    expect(warnings[0]).toContain('events/old_tower.ts');
    expect(warnings[0]).toContain('regions/old_tower.ts');
  });

  it('读取不存在的 key 不崩溃，界面回退 [missing: key] 且只在开发期警告一次', () => {
    const { i18n, warnings } = makeI18n();
    expect(i18n.t('missing.key')).toBe('[missing: missing.key]');
    expect(i18n.t('missing.key')).toBe('[missing: missing.key]');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('missing.key');

    const prod = makeI18n(false);
    expect(prod.i18n.t('missing.key')).toBe('[missing: missing.key]');
    expect(prod.warnings).toEqual([]);
  });
});

describe('i18n 变量插值与全局上下文', () => {
  it('支持 {varName} 插值，显式 params 优先于全局上下文解析器', () => {
    const { i18n } = makeI18n();
    i18n.registerLocale('zh-CN', {
      'test.greet': '「{playerName}？行，挺好记的。」',
      'test.mix': '{playerName} 带着 {count} 份 {item}',
    });
    i18n.setContextResolver(() => ({ playerName: '旅人' }));

    expect(i18n.t('test.greet')).toBe('「旅人？行，挺好记的。」');
    expect(i18n.t('test.greet', { playerName: '阿岚' })).toBe('「阿岚？行，挺好记的。」');
    expect(i18n.t('test.mix', { count: 2, item: '干粮' })).toBe('旅人 带着 2 份 干粮');
    // 未提供的占位符保持原样，不会变成 undefined
    expect(i18n.t('test.mix', { count: 2 })).toBe('旅人 带着 2 份 {item}');
  });

  it('GameEngine 自动绑定 StateStore.player.name，改名后无需重新绑定即可生效', () => {
    const reg = createContentRegistry('zh-CN');
    const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
    engine.setAutoSave(false);
    engine.start();
    engine.dispatch({ type: 'NEW_GAME', seed: 1 });

    reg.i18n.registerLocale('zh-CN', { 'test.player_greet': '「{playerName}？行，挺好记的。」' });
    expect(reg.t('test.player_greet')).toBe('「旅人？行，挺好记的。」');

    engine.store.mutate((s) => {
      s.player.name = '阿岚';
    });
    expect(reg.t('test.player_greet')).toBe('「阿岚？行，挺好记的。」');
    expect(reg.t('test.player_greet', { playerName: '路人' })).toBe('「路人？行，挺好记的。」');
  });

  it('打包的 zh-CN 文案全部可读且无缺失回退', () => {
    const reg = createContentRegistry('zh-CN');
    const dict = reg.i18n.getMessages('zh-CN');
    expect(Object.keys(dict).length).toBeGreaterThanOrEqual(292);
    for (const key of Object.keys(dict)) {
      expect(reg.t(key), key).not.toContain('[missing:');
    }
  });
});
