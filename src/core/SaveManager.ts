import { GameStateSchema, SaveEnvelopeSchema } from './schemas';
import { CURRENT_SCHEMA_VERSION, SAVE_VERSION_TAG } from './version';
import type { GameState, StoryReadingProgress } from './types';
import type { ContentRegistry } from './Registry';

/** 旧版本 / 缺少版本 tag 的存档：因破坏性变动不可用 */
export class SaveIncompatibleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveIncompatibleError';
  }
}

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly prefix = 'ashfog') {}

  getItem(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(`${this.prefix}:${key}`) ?? null;
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    globalThis.localStorage.setItem(`${this.prefix}:${key}`, value);
  }

  removeItem(key: string): void {
    try {
      globalThis.localStorage?.removeItem(`${this.prefix}:${key}`);
    } catch {
      // ignore
    }
  }
}

export class MemoryStorageAdapter implements StorageAdapter {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

export interface SaveSummary {
  locationId: string;
  phase: 'prologue' | 'world';
  time: number;
  corruption: number;
  nodeTitleKey: string;
}

export interface SaveEnvelope {
  schemaVersion: number;
  versionTag: string;
  slotId: string;
  savedAt: number;
  label: string;
  summary: SaveSummary;
  state: GameState;
}

export interface SlotInfo {
  slotId: string;
  exists: boolean;
  savedAt?: number;
  label?: string;
  summary?: SaveSummary;
  error?: string;
  /** 缺少或不匹配版本 tag 的旧存档：因破坏性变动不可用 */
  incompatible?: boolean;
}

export const AUTO_SLOT = 'auto';
export const MANUAL_SLOTS = ['manual_1', 'manual_2', 'manual_3'] as const;
export const ALL_SLOTS = [AUTO_SLOT, ...MANUAL_SLOTS] as const;

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export class SaveManager {
  private storyReadingProvider?: (state: GameState) => StoryReadingProgress | undefined;

  constructor(
    private readonly storage: StorageAdapter,
    private readonly reg: ContentRegistry,
  ) {}

  private key(slotId: string): string {
    return `save:${slotId}`;
  }

  /** 所有手动、自动存档共用此快照入口；导入等非当前游戏状态由提供方原样放行。 */
  setStoryReadingProvider(provider: (state: GameState) => StoryReadingProgress | undefined): void {
    this.storyReadingProvider = provider;
  }

  save(slotId: string, state: GameState, label?: string): SaveEnvelope {
    const snapshot = structuredClone(state);
    const reading = this.storyReadingProvider?.(state);
    if (reading) snapshot.storyReading = structuredClone(reading);
    const envelope: SaveEnvelope = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      versionTag: SAVE_VERSION_TAG,
      slotId,
      savedAt: Date.now(),
      label: label ?? this.reg.t('ui.save.default_label', { time: state.time }),
      summary: {
        locationId: state.locationId,
        phase: state.phase,
        time: state.time,
        corruption: state.stats.corruption ?? 0,
        nodeTitleKey: this.reg.nodes.has(state.locationId)
          ? this.reg.nodes.get(state.locationId).titleKey
          : state.locationId,
      },
      state: snapshot,
    };
    this.storage.setItem(this.key(slotId), JSON.stringify(envelope));
    return envelope;
  }

  load(slotId: string): GameState {
    const rawText = this.storage.getItem(this.key(slotId));
    if (!rawText) throw new Error(this.reg.t('ui.save.err_empty'));
    const parsed = this.parseEnvelopeJson(rawText);
    return structuredClone(parsed.state);
  }

  delete(slotId: string): void {
    this.storage.removeItem(this.key(slotId));
  }

  exists(slotId: string): boolean {
    return this.storage.getItem(this.key(slotId)) !== null;
  }

  list(): SlotInfo[] {
    return ALL_SLOTS.map((slotId) => {
      const raw = this.storage.getItem(this.key(slotId));
      if (!raw) return { slotId, exists: false };
      try {
        const env = this.parseEnvelopeJson(raw, false);
        return {
          slotId,
          exists: true,
          savedAt: env.savedAt,
          label: env.label,
          summary: env.summary,
        };
      } catch (err) {
        return {
          slotId,
          exists: true,
          error: (err as Error).message,
          incompatible: err instanceof SaveIncompatibleError,
        };
      }
    });
  }

  latestSlot(): string | null {
    const existing = this.list().filter((s) => s.exists && !s.error && s.savedAt !== undefined);
    existing.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
    return existing[0]?.slotId ?? null;
  }

  exportSlot(slotId: string, format: 'json' | 'base64' = 'json'): string {
    const raw = this.storage.getItem(this.key(slotId));
    if (!raw) throw new Error(this.reg.t('ui.save.err_empty'));
    if (format === 'base64') return toBase64(raw);
    return JSON.stringify(JSON.parse(raw), null, 2);
  }

  importToSlot(rawInput: string, slotId: string, format: 'auto' | 'json' | 'base64' = 'auto'): GameState {
    const trimmed = rawInput.trim();
    if (!trimmed) throw new Error(this.reg.t('ui.save.err_import_empty'));
    let jsonText = trimmed;
    if (format === 'base64' || (format === 'auto' && !trimmed.startsWith('{'))) {
      try {
        jsonText = fromBase64(trimmed);
      } catch {
        throw new Error(this.reg.t('ui.save.err_import_format'));
      }
    }
    const envelope = this.parseEnvelopeJson(jsonText);
    this.save(slotId, envelope.state, envelope.label);
    return envelope.state;
  }

  private parseEnvelopeJson(text: string, validateState = true): SaveEnvelope {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error(this.reg.t('ui.save.err_parse'));
    }
    const rawObj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    if (!rawObj) throw new Error(this.reg.t('ui.save.err_parse'));

    // 版本 tag 校验：缺少 tag 或与当前剧情版本不一致的旧存档一律不可用（不再做旧档兼容迁移）
    if (typeof rawObj.versionTag !== 'string' || rawObj.versionTag !== SAVE_VERSION_TAG) {
      throw new SaveIncompatibleError(this.reg.t('ui.save.err_incompatible'));
    }

    const envelope = SaveEnvelopeSchema.parse(raw);
    if (envelope.schemaVersion > CURRENT_SCHEMA_VERSION) {
      throw new Error(this.reg.t('ui.save.err_too_new', { version: envelope.schemaVersion }));
    }
    if (envelope.schemaVersion < CURRENT_SCHEMA_VERSION) {
      throw new SaveIncompatibleError(this.reg.t('ui.save.err_incompatible'));
    }

    const state = validateState ? GameStateSchema.parse(envelope.state) : (envelope.state as unknown as GameState);
    if (validateState && !this.reg.nodes.has(state.locationId)) {
      throw new Error(this.reg.t('ui.save.err_node_missing', { nodeId: state.locationId }));
    }
    return { ...envelope, state: state as GameState };
  }
}
