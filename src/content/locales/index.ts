import type { I18n, LocaleTree } from '../../core/i18n';
import { registerLocaleModules } from './loader';

/**
 * 自动发现 src/content/locales/<lang>/ 下的全部文案模块：
 * - zh-CN/ui.ts               -> ui.*
 * - zh-CN/stats.ts            -> stat.*
 * - zh-CN/items.ts            -> item.*
 * - zh-CN/world.ts            -> world.*
 * - zh-CN/events/<name>.ts    -> <name>.*
 *
 * 新增地区/支线剧情时，只需在 events/ 下新建一个文件，无需改本文件或任何注册表。
 * 新增语言时，新建 locales/<lang>/ 目录并按同样结构放置文件即可被自动扫描。
 */
const localeModules = import.meta.glob('./*/**/*.ts', {
  eager: true,
  import: 'default',
});

export function registerBundledLocales(i18n: I18n): void {
  const modules = Object.entries(localeModules).map(([path, tree]) => ({
    path,
    tree: tree as LocaleTree,
  }));
  registerLocaleModules(i18n, modules);
}
