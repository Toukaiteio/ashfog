import { ContentRegistry } from '../core/Registry';
import { validateContentIntegrity } from './validate';
import { INITIAL_LOADOUT } from './config/initialLoadout';
import {
  EventNodeSchema,
  ItemDefSchema,
  StatDefSchema,
  TagDefSchema,
  TriggerDefSchema,
} from '../core/schemas';
import type { EventNode, ItemDef, StatDef, TagDef, TriggerDef } from '../core/types';

/**
 * 自动发现注册：只需在对应目录新增一个文件并 export default 数据对象，
 * 无需修改本文件或任何核心代码。
 */
const statModules = import.meta.glob('./stats/*.ts', { eager: true, import: 'default' });
const itemModules = import.meta.glob('./items/*.ts', { eager: true, import: 'default' });
const tagModules = import.meta.glob('./tags/*.ts', { eager: true, import: 'default' });
const nodeModules = {
  ...import.meta.glob('./prologue/*.ts', { eager: true, import: 'default' }),
  ...import.meta.glob('./nodes/*.ts', { eager: true, import: 'default' }),
};
const triggerModules = import.meta.glob('./triggers/*.ts', { eager: true, import: 'default' });
const localeModules = import.meta.glob('./locales/*.json', { eager: true, import: 'default' });

export function createContentRegistry(locale = 'zh-CN'): ContentRegistry {
  const reg = new ContentRegistry();
  reg.initialInventory = { ...INITIAL_LOADOUT };

  for (const [path, dict] of Object.entries(localeModules)) {
    const loc = path.split('/').pop()!.replace('.json', '');
    reg.registerLocale(loc, dict as Record<string, string>);
  }

  for (const raw of Object.values(statModules)) {
    const def: StatDef = StatDefSchema.parse(raw);
    reg.stats.register(def);
  }
  for (const raw of Object.values(itemModules)) {
    const def: ItemDef = ItemDefSchema.parse(raw);
    reg.items.register(def);
  }
  for (const raw of Object.values(tagModules)) {
    const def: TagDef = TagDefSchema.parse(raw);
    reg.tags.register(def);
  }
  for (const raw of Object.values(nodeModules)) {
    const def: EventNode = EventNodeSchema.parse(raw);
    reg.nodes.register(def);
  }
  for (const raw of Object.values(triggerModules)) {
    const def: TriggerDef = TriggerDefSchema.parse(raw);
    reg.triggers.register(def);
  }

  validateContentIntegrity(reg, locale);
  return reg;
}
