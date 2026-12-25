/**
 * 轻量 i18n 内核（纯 TS，不依赖 DOM / content）。
 *
 * - 按 locale 注册扁平文案字典，支持缺失时回退到 fallbackLocale
 * - 支持 {varName} 插值：显式 params 优先，其次读取全局上下文解析器（如 StateStore.player.name）
 * - 开发环境（import.meta.env.DEV）下对重复 key 与缺失 key 输出明确警告
 * - 缺失 key 不崩溃，统一回退显示 [missing: key]
 */

export type LocaleMessages = Record<string, string>;

/** 文案文件默认导出的嵌套对象结构；加载器会按命名空间拍平成点分 key。 */
export type LocaleTree = { readonly [key: string]: string | LocaleTree };

export type I18nParams = Record<string, string | number>;

export type I18nContext = Record<string, string | number | null | undefined>;

export type I18nContextResolver = () => I18nContext;

export interface I18nOptions {
  defaultLocale?: string;
  fallbackLocale?: string;
  dev?: boolean;
  warn?: (message: string) => void;
}

interface MessageRecord {
  value: string;
  source: string;
}

export class I18n {
  private readonly locales = new Map<string, Map<string, MessageRecord>>();
  private readonly warnedMissing = new Set<string>();
  private contextResolver: I18nContextResolver | null = null;

  readonly defaultLocale: string;
  readonly fallbackLocale: string;
  private readonly dev: boolean;
  private readonly warn: (message: string) => void;

  constructor(options: I18nOptions = {}) {
    this.defaultLocale = options.defaultLocale ?? 'zh-CN';
    this.fallbackLocale = options.fallbackLocale ?? 'zh-CN';
    this.dev = options.dev ?? Boolean(import.meta.env?.DEV);
    this.warn = options.warn ?? ((message: string) => console.warn(message));
  }

  /**
   * 注册某个语言的扁平字典。
   * source 用于重复 key 警告时定位来源文件（如 events/prologue.ts）。
   */
  registerLocale(locale: string, messages: LocaleMessages, source = '<inline>'): void {
    let bucket = this.locales.get(locale);
    if (!bucket) {
      bucket = new Map<string, MessageRecord>();
      this.locales.set(locale, bucket);
    }

    for (const [key, value] of Object.entries(messages)) {
      if (typeof value !== 'string') {
        if (this.dev) this.warn(`[i18n] 文案「${key}」（${locale}，来源：${source}）不是字符串，已忽略`);
        continue;
      }
      const existing = bucket.get(key);
      if (existing) {
        if (this.dev) {
          const where =
            existing.source === source
              ? `文件内重复（来源：${source}）`
              : `来源冲突：${existing.source} 与 ${source}`;
          this.warn(`[i18n] 重复的文案 key「${key}」（${locale}），${where}，保留先注册的值`);
        }
        continue;
      }
      bucket.set(key, { value, source });
    }
  }

  /**
   * 设置全局上下文解析器。每次插值时实时读取，因此 StateStore 更新后会自动生效。
   * 显式传入 t() 的 params 始终优先于这里解析出的值。
   */
  setContextResolver(resolver: I18nContextResolver | null): void {
    this.contextResolver = resolver;
  }

  has(locale: string, key: string): boolean {
    return this.lookup(locale, key) !== undefined;
  }

  get(locale: string, key: string): string | undefined {
    return this.lookup(locale, key)?.value;
  }

  /** 导出某个语言的扁平字典（供测试 / 内容校验使用）。 */
  getMessages(locale = this.defaultLocale): Readonly<LocaleMessages> {
    const bucket = this.locales.get(locale);
    const out: LocaleMessages = {};
    if (!bucket) return out;
    for (const [key, record] of bucket) out[key] = record.value;
    return out;
  }

  t(key: string, params?: I18nParams, locale = this.defaultLocale): string {
    const record = this.lookup(locale, key);
    if (!record) {
      if (this.dev) {
        const warnKey = `${locale}:${key}`;
        if (!this.warnedMissing.has(warnKey)) {
          this.warnedMissing.add(warnKey);
          this.warn(`[i18n] 缺少文案 key「${key}」（locale: ${locale}），回退显示 [missing: ${key}]`);
        }
      }
      return `[missing: ${key}]`;
    }

    const raw = record.value;
    if (!raw.includes('{')) return raw;

    const context = this.contextResolver?.() ?? {};
    return raw.replace(/\{(\w+)\}/g, (match, name: string) => {
      if (params && Object.prototype.hasOwnProperty.call(params, name) && params[name] !== undefined) {
        return String(params[name]);
      }
      const ctxValue = context[name];
      return ctxValue !== undefined && ctxValue !== null ? String(ctxValue) : match;
    });
  }

  private lookup(locale: string, key: string): MessageRecord | undefined {
    const direct = this.locales.get(locale)?.get(key);
    if (direct) return direct;
    if (locale !== this.fallbackLocale) {
      return this.locales.get(this.fallbackLocale)?.get(key);
    }
    return undefined;
  }
}
