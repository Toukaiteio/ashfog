import type { I18n, LocaleMessages, LocaleTree } from '../../core/i18n';

/**
 * 根级领域文件的命名空间映射。
 * 剧情章节不在这里维护：events/ 下的文件名就是命名空间。
 */
const ROOT_NAMESPACE_ALIASES: Readonly<Record<string, string>> = {
  ui: 'ui',
  stats: 'stat',
  items: 'item',
  world: 'world',
  npcs: 'npc',
  achievements: 'achievement',
  quests: 'quest',
  buffs: 'buff',
  equipment: 'equipment',
};

export interface LocaleModuleInput {
  /** import.meta.glob 返回的路径，如 ./zh-CN/events/prologue.ts */
  path: string;
  /** 文件 export default 的嵌套文案树 */
  tree: unknown;
}

export interface ResolvedLocaleModule {
  locale: string;
  namespace: string;
  /** 相对语言目录的源文件路径，用于重复 key 警告 */
  source: string;
}

/**
 * 从文件路径推导语言与命名空间：
 * - ./zh-CN/ui.ts               -> locale=zh-CN, namespace=ui
 * - ./zh-CN/stats.ts            -> locale=zh-CN, namespace=stat
 * - ./zh-CN/items.ts            -> locale=zh-CN, namespace=item
 * - ./zh-CN/world.ts            -> locale=zh-CN, namespace=world
 * - ./zh-CN/events/prologue.ts  -> locale=zh-CN, namespace=prologue
 * - ./zh-CN/events/old_tower.ts -> locale=zh-CN, namespace=old_tower
 */
export function resolveLocaleModulePath(path: string): ResolvedLocaleModule {
  const normalized = path.replace(/\\/g, '/');
  const match =
    normalized.match(/^\.\/([^/]+)\/(.+)\.ts$/) ??
    normalized.match(/\/locales\/([^/]+)\/(.+)\.ts$/);

  if (!match) {
    throw new Error(`[i18n] 无法从路径推导 locale 与命名空间：${path}`);
  }

  const [, locale, relative] = match;
  const segments = relative.split('/');
  const base = segments[segments.length - 1];
  const namespace = segments.length === 1 ? (ROOT_NAMESPACE_ALIASES[base] ?? base) : base;

  return { locale, namespace, source: `${relative}.ts` };
}

/**
 * 把嵌套文案树拍平成点分 key，并自动加上命名空间前缀。
 * 例：{ node: { title: '...' } } + 'prologue' -> { 'prologue.node.title': '...' }
 */
export function flattenLocaleTree(tree: LocaleTree, namespace: string): LocaleMessages {
  const out: LocaleMessages = {};

  const walk = (node: LocaleTree, prefix: string): void => {
    for (const [key, value] of Object.entries(node)) {
      if (!key) throw new Error('文案 key 不能为空');
      const fullKey = `${prefix}.${key}`;
      if (typeof value === 'string') {
        out[fullKey] = value;
        continue;
      }
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        walk(value as LocaleTree, fullKey);
        continue;
      }
      throw new Error(`文案值必须是字符串或嵌套对象：${fullKey}`);
    }
  };

  walk(tree, namespace);
  return out;
}

/** 按路径排序后注册所有语言模块，保证重复 key 的「保留先注册值」结果稳定。 */
export function registerLocaleModules(i18n: I18n, modules: LocaleModuleInput[]): void {
  const sorted = [...modules].sort((a, b) => a.path.localeCompare(b.path));

  for (const mod of sorted) {
    const { locale, namespace, source } = resolveLocaleModulePath(mod.path);
    if (!mod.tree || typeof mod.tree !== 'object' || Array.isArray(mod.tree)) {
      throw new Error(`[i18n] ${mod.path} 必须 export default 一个嵌套文案对象`);
    }

    let flat: LocaleMessages;
    try {
      flat = flattenLocaleTree(mod.tree as LocaleTree, namespace);
    } catch (err) {
      throw new Error(`[i18n] ${source} 文案格式错误：${(err as Error).message}`);
    }

    i18n.registerLocale(locale, flat, source);
  }
}
