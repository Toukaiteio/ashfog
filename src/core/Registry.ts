import { I18n, type I18nParams, type LocaleMessages } from './i18n';
import type {
  CgSceneDef,
  EventNode,
  ItemDef,
  ScavengePoolDef,
  StatDef,
  TagDef,
  TimedObjectiveDef,
  TriggerDef,
} from './types';
import type { NpcDefinition } from './npc/types';
import type { GlossaryEntry } from './glossary';
import type { AchievementDefinition } from './achievements';
import type { QuestDefinition } from './quests';
import type { CombatEnemyDef } from './combat';
import type { BuffDef } from './buffs';

export class Registry<T extends { id: string }> {
  private map = new Map<string, T>();

  constructor(private readonly kind: string) {}

  register(def: T): void {
    if (this.map.has(def.id)) {
      throw new Error(`[Registry] ${this.kind} 重复注册 id: ${def.id}`);
    }
    this.map.set(def.id, def);
  }

  get(id: string): T {
    const found = this.map.get(id);
    if (!found) throw new Error(`[Registry] ${this.kind} 未找到 id: ${id}`);
    return found;
  }

  tryGet(id: string): T | undefined {
    return this.map.get(id);
  }

  has(id: string): boolean {
    return this.map.has(id);
  }

  all(): T[] {
    return [...this.map.values()];
  }

  ids(): string[] {
    return [...this.map.keys()];
  }
}

export class ContentRegistry {
  readonly stats = new Registry<StatDef>('stat');
  readonly items = new Registry<ItemDef>('item');
  readonly tags = new Registry<TagDef>('tag');
  readonly nodes = new Registry<EventNode>('node');
  readonly cgScenes = new Registry<CgSceneDef>('cg');
  readonly triggers = new Registry<TriggerDef>('trigger');
  readonly npcs = new Registry<NpcDefinition>('npc');
  readonly glossary = new Registry<GlossaryEntry>('glossary');
  readonly achievements = new Registry<AchievementDefinition>('achievement');
  readonly quests = new Registry<QuestDefinition>('quest');
  readonly timedObjectives = new Registry<TimedObjectiveDef>('timedObjective');
  readonly enemies = new Registry<CombatEnemyDef>('enemy');
  readonly buffs = new Registry<BuffDef>('buff');
  readonly scavengePools = new Registry<ScavengePoolDef>('scavengePool');
  readonly i18n: I18n;
  readonly startNodeId = 'prologue_departure';
  initialInventory: Record<string, number> = {};

  constructor(i18n: I18n = new I18n()) {
    this.i18n = i18n;
  }

  registerLocale(locale: string, dict: LocaleMessages, source?: string): void {
    this.i18n.registerLocale(locale, dict, source);
  }

  t(key: string, params?: I18nParams, locale?: string): string {
    return this.i18n.t(key, params, locale);
  }

  orderedStats(): StatDef[] {
    return this.stats.all().sort((a, b) => a.order - b.order);
  }

  coreStats(): StatDef[] {
    return this.orderedStats().filter((s) => !s.hidden && s.group !== 'survival');
  }

  survivalStats(): StatDef[] {
    return this.orderedStats().filter((s) => !s.hidden && s.group === 'survival');
  }
}
