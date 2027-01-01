import { ContentRegistry } from '../core/Registry';
import { I18n } from '../core/i18n';
import { campusRevisits, campusStoryChoices } from './campus/story';
import { homecomingChoices, homecomingNodes, homecomingNpcAvailability } from './homecoming/story';
import { relationshipChoices } from './relationships/story';
import { academicChoices } from './campus/academics';
import { festivalChoices } from './festivals/story';
import { regionalEncounterChoices } from './encounters/choices';
import { mainlineChoices } from './mainline/story';
import { roadNodes } from './roads/nodes';
import { shopChoices } from './economy/choices';
import { validateContentIntegrity } from './validate';
import { INITIAL_LOADOUT } from './config/initialLoadout';
import { registerBundledLocales } from './locales';
import {
  CgSceneDefSchema,
  EventNodeSchema,
  ItemDefSchema,
  NpcDefinitionSchema,
  ScavengePoolDefSchema,
  StatDefSchema,
  TagDefSchema,
  TimedObjectiveDefSchema,
  TriggerDefSchema,
} from '../core/schemas';
import type { EventNode, ItemDef, ScavengePoolDef, StatDef, TagDef, TimedObjectiveDef, TriggerDef } from '../core/types';
import type { CombatEnemyDef } from '../core/combat';
import { z } from 'zod';
import type { NpcDefinition } from '../core/npc/types';
import { GlossaryEntrySchema } from '../core/glossary';
import { AchievementDefinitionSchema, type AchievementDefinition } from '../core/achievements';
import { QuestDefinitionSchema, type QuestDefinition } from '../core/quests';
import { BuffDefSchema } from '../core/buffs';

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
  ...import.meta.glob('./dorm/*.ts', { eager: true, import: 'default' }),
};
const cgModules = import.meta.glob('./cg/*.ts', { eager: true, import: 'default' });
const triggerModules = import.meta.glob('./triggers/*.ts', { eager: true, import: 'default' });
const npcModules = import.meta.glob('./npcs/*.ts', { eager: true, import: 'default' });
const glossaryModules = import.meta.glob('./glossary/*.ts', { eager: true, import: 'default' });
const achievementModules = import.meta.glob('./achievements/*.ts', { eager: true, import: 'default' });
const scavengeModules = import.meta.glob('./scavenge/*.ts', { eager: true, import: 'default' });
const questModules = import.meta.glob('./quests/*.ts', { eager: true, import: 'default' });
const objectiveModules = import.meta.glob('./objectives/*.ts', { eager: true, import: 'default' });
const enemyModules = import.meta.glob('./enemies/*.ts', { eager: true, import: 'default' });
const buffModules = import.meta.glob('./buffs/*.ts', { eager: true, import: 'default' });

const EnemySchema = z.object({
  style: z.enum(['stalker', 'spitter', 'brute']).optional(),
  id: z.string().min(1),
  nameKey: z.string().min(1),
  maxHp: z.number().int().positive(),
  minAtk: z.number().int().nonnegative(),
  maxAtk: z.number().int().nonnegative(),
  corruptionOnHit: z.number().int().nonnegative().optional(),
  fogCreature: z.boolean().optional(),
  lootItemId: z.string().optional(),
  lootCount: z.number().int().positive().optional(),
  traitKeys: z.array(z.string()),
});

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
  for (const raw of [...Object.values(nodeModules), ...homecomingNodes, ...roadNodes]) {
    const source = raw as EventNode;
    const extra = [...regionalEncounterChoices(source.id), ...mainlineChoices(source.id), ...homecomingChoices(source.id), ...campusStoryChoices(source.id), ...relationshipChoices(source.id), ...academicChoices(source.id), ...festivalChoices(source.id)];
    const def: EventNode = EventNodeSchema.parse({
      ...source,
      choices: [...extra, ...shopChoices(source.id), ...source.choices].map(c => homecomingNpcAvailability(source.id, c)),
      textVariants: [...(campusRevisits[source.id] ?? []), ...(source.textVariants ?? [])],
    });
    reg.nodes.register(def);
  }
  for (const raw of Object.values(cgModules)) {
    reg.cgScenes.register(CgSceneDefSchema.parse(raw));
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
  for (const raw of Object.values(questModules)) {
    const def: QuestDefinition = QuestDefinitionSchema.parse(raw);
    reg.quests.register(def);
  }
  for (const raw of Object.values(objectiveModules)) {
    const def: TimedObjectiveDef = TimedObjectiveDefSchema.parse(raw);
    reg.timedObjectives.register(def);
  }
  for (const raw of Object.values(enemyModules)) {
    const def: CombatEnemyDef = EnemySchema.parse(raw);
    reg.enemies.register(def);
  }
  for (const raw of Object.values(buffModules)) {
    reg.buffs.register(BuffDefSchema.parse(raw));
  }

  validateContentIntegrity(reg, locale);
  return reg;
}
