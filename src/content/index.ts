import { ContentRegistry } from '../core/Registry';
import { I18n } from '../core/i18n';
import { validateContentIntegrity } from './validate';
import { INITIAL_LOADOUT } from './config/initialLoadout';
import { registerBundledLocales } from './locales';
import {
  EventNodeSchema,
  ItemDefSchema,
  NpcDefinitionSchema,
  ScavengePoolDefSchema,
  StatDefSchema,
  TagDefSchema,
  TriggerDefSchema,
} from '../core/schemas';
import type { EventNode, ItemDef, ScavengePoolDef, StatDef, TagDef, TriggerDef } from '../core/types';
import type { NpcDefinition } from '../core/npc/types';
import { GlossaryEntrySchema } from '../core/glossary';
import { AchievementDefinitionSchema, type AchievementDefinition } from '../core/achievements';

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
const npcModules = import.meta.glob('./npcs/*.ts', { eager: true, import: 'default' });
const glossaryModules = import.meta.glob('./glossary/*.ts', { eager: true, import: 'default' });
const achievementModules = import.meta.glob('./achievements/*.ts', { eager: true, import: 'default' });
const scavengeModules = import.meta.glob('./scavenge/*.ts', { eager: true, import: 'default' });

export function createContentRegistry(locale = 'zh-CN'): ContentRegistry {
  const reg = new ContentRegistry(new I18n({ defaultLocale: locale, fallbackLocale: 'zh-CN' }));
  reg.initialInventory = { ...INITIAL_LOADOUT };
  registerBundledLocales(reg.i18n);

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
  for (const raw of Object.values(npcModules)) {
    const def: NpcDefinition = NpcDefinitionSchema.parse(raw);
    reg.npcs.register(def);
  }
  for (const raw of Object.values(glossaryModules)) {
    const def = GlossaryEntrySchema.parse(raw);
    reg.glossary.register(def);
  }
  for (const raw of Object.values(achievementModules)) {
    const def: AchievementDefinition = AchievementDefinitionSchema.parse(raw);
    reg.achievements.register(def);
  }
  for (const raw of Object.values(scavengeModules)) {
    const def: ScavengePoolDef = ScavengePoolDefSchema.parse(raw);
    reg.scavengePools.register(def);
  }

  validateContentIntegrity(reg, locale);
  return reg;
}
