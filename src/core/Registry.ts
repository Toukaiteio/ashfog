import type {
  EventNode,
  ItemDef,
  StatDef,
  TagDef,
  TriggerDef,
} from './types';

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

export type LocaleDict = Record<string, string>;

export class ContentRegistry {
  readonly stats = new Registry<StatDef>('stat');
  readonly items = new Registry<ItemDef>('item');
  readonly tags = new Registry<TagDef>('tag');
  readonly nodes = new Registry<EventNode>('node');
  readonly triggers = new Registry<TriggerDef>('trigger');
  private locales: Record<string, LocaleDict> = {};
  readonly startNodeId = 'prologue.01_ember_dying';
  initialInventory: Record<string, number> = {};

  registerLocale(locale: string, dict: LocaleDict): void {
    this.locales[locale] = { ...(this.locales[locale] ?? {}), ...dict };
  }

  t(key: string, params?: Record<string, string | number>, locale = 'zh-CN'): string {
    const raw = this.locales[locale]?.[key] ?? this.locales['zh-CN']?.[key] ?? key;
    if (!params) return raw;
    return raw.replace(/\{(\w+)\}/g, (_, name: string) =>
      params[name] !== undefined ? String(params[name]) : `{${name}}`,
    );
  }

  orderedStats(): StatDef[] {
    return this.stats.all().sort((a, b) => a.order - b.order);
  }
}
