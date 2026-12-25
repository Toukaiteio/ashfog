import { GameStateSchema, SaveEnvelopeSchema } from './schemas';
import { CURRENT_SCHEMA_VERSION } from './version';
import {
  DEFAULT_PLAYER_GENDER,
  DEFAULT_PLAYER_NAME,
  DEFAULT_SURVIVAL_STATS,
  createAllUnlockedHudMap,
  createLockedHudMap,
  normalizePlayerName,
} from './defaults';
import type { HudModule } from './defaults';
import type { GameState } from './types';
import type { ContentRegistry } from './Registry';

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
}

export const AUTO_SLOT = 'auto';
export const MANUAL_SLOTS = ['manual_1', 'manual_2', 'manual_3'] as const;
export const ALL_SLOTS = [AUTO_SLOT, ...MANUAL_SLOTS] as const;

type MigrationStep = (raw: Record<string, unknown>) => Record<string, unknown>;

/**
 * 存档迁移表：key 为源版本号，函数返回下一版本号的 state。
 * 例如未来 schemaVersion 3 -> 4 时，只需在 migrations 中新增 3: (s) => ({...s, schemaVersion: 4, ...})。
 */
export const SAVE_MIGRATIONS: Record<number, MigrationStep> = {
  // 0 -> 1：补齐早期原型缺失的 flags / triggeredOnce / visitedNodes / rngState 等字段
  0: (s) => {
    const stats = (s.stats ?? {}) as Record<string, number>;
    return {
      ...s,
      schemaVersion: 1,
      rngState: typeof s.rngState === 'number' ? s.rngState : 1,
      flags: s.flags ?? {},
      triggeredOnce: s.triggeredOnce ?? [],
      visitedNodes: s.visitedNodes ?? (s.locationId ? [s.locationId] : []),
      stats: { ...stats },
      tags: s.tags ?? [],
      inventory: s.inventory ?? {},
      log: s.log ?? [],
      logSeq: s.logSeq ?? 0,
      phase: s.phase ?? 'prologue',
    };
  },
  // 1 -> 2：新增主角数据结构 player.name，旧档默认命名为「旅人」
  1: (s) => {
    const rawPlayer = s.player;
    const player = rawPlayer && typeof rawPlayer === 'object' ? (rawPlayer as Record<string, unknown>) : {};
    const rawName = player.name;
    const name = normalizePlayerName(typeof rawName === 'string' ? rawName : DEFAULT_PLAYER_NAME);
    return {
      ...s,
      schemaVersion: 2,
      player: { ...player, name },
    };
  },
  // 2 -> 3：新增生存指标（饱食/水分/营养）、player.gender/flags、hudUnlocked、NPC 运行时容器
  2: (s) => {
    const rawPlayer = s.player && typeof s.player === 'object' ? (s.player as Record<string, unknown>) : {};
    const rawPlayerFlags =
      rawPlayer.flags && typeof rawPlayer.flags === 'object' ? (rawPlayer.flags as Record<string, unknown>) : {};
    const stats = (s.stats && typeof s.stats === 'object' ? s.stats : {}) as Record<string, number>;
    const rawGender = rawPlayer.gender;
    const gender =
      rawGender === 'female' || rawGender === 'other' || rawGender === 'male'
        ? rawGender
        : DEFAULT_PLAYER_GENDER;
    const rawName = rawPlayer.name;
    // 旧版序章节点已被定稿序章替换：旧序章存档迁到新序章起点，避免读档时找不到场景。
    const legacyPrologueNodes = new Set([
      'prologue.01_ember_dying',
      'prologue.02_beacon_breach',
      'prologue.03_oath_mark',
      'prologue.04_threshold',
    ]);
    const legacyPrologue =
      typeof s.locationId === 'string' && legacyPrologueNodes.has(s.locationId);
    return {
      ...s,
      schemaVersion: 3,
      locationId: legacyPrologue ? 'prologue_departure' : s.locationId,
      phase: legacyPrologue ? 'prologue' : s.phase,
      hudUnlocked: legacyPrologue
        ? false
        : typeof s.hudUnlocked === 'boolean'
          ? s.hudUnlocked
          : true,
      player: {
        ...rawPlayer,
        name: normalizePlayerName(typeof rawName === 'string' ? rawName : DEFAULT_PLAYER_NAME),
        gender,
        flags: rawPlayerFlags,
      },
      stats: {
        ...stats,
        hunger: typeof stats.hunger === 'number' ? stats.hunger : DEFAULT_SURVIVAL_STATS.hunger,
        thirst: typeof stats.thirst === 'number' ? stats.thirst : DEFAULT_SURVIVAL_STATS.thirst,
        nutrition: typeof stats.nutrition === 'number' ? stats.nutrition : DEFAULT_SURVIVAL_STATS.nutrition,
      },
      npcs: s.npcs && typeof s.npcs === 'object' ? s.npcs : {},
    };
  },
  // 3 -> 4：hudUnlocked 布尔值升级为模块级 unlockedHud，并增加 objectiveKey
  3: (s) => {
    const legacyNodesToStart = new Set([
      'prologue.01_ember_dying',
      'prologue.02_beacon_breach',
      'prologue.03_oath_mark',
      'prologue.04_threshold',
    ]);
    const loc = typeof s.locationId === 'string' ? s.locationId : '';
    const relocated = legacyNodesToStart.has(loc);
    const locked = createLockedHudMap();

    let unlocked: Record<HudModule, boolean> = locked;
    if (!relocated) {
      if (s.hudUnlocked === true) {
        unlocked = createAllUnlockedHudMap();
      } else if (s.hudUnlocked === false) {
        // 旧版沉浸期存档（如宿舍/列车上）：按节点位置恢复对应阶段的模块，避免进度回退
        const stationBefore = new Set(['prologue_departure', 'prologue_station', 'prologue.01_ember_dying']);
        if (!stationBefore.has(loc)) {
          if (loc === 'prologue_station') unlocked.objective = true;
          else if (loc === 'prologue_train') { unlocked.objective = true; unlocked.inventory = true; unlocked.time = true; }
          else { unlocked.objective = true; unlocked.inventory = true; unlocked.time = true; unlocked.npc = true; unlocked.survival = true; }
        }
      } else {
        // 更早版本或字段缺失：非纯序章按全解锁处理
        unlocked = s.phase === 'prologue' ? createLockedHudMap() : createAllUnlockedHudMap();
      }
    }

    const { hudUnlocked: _legacyHudFlag, ...rest } = s;
    void _legacyHudFlag;
    return {
      ...rest,
      schemaVersion: 4,
      locationId: relocated ? 'prologue_departure' : s.locationId,
      unlockedHud: Object.fromEntries(Object.entries(unlocked)) as Record<HudModule, boolean>,
      objectiveKey: typeof s.objectiveKey === 'string' ? s.objectiveKey : null,
    };
  },
  // 4 -> 5：新增 JRPG 分阶段图鉴进度 codex
  4: (s) => ({
    ...s,
    schemaVersion: 5,
    codex: s.codex && typeof s.codex === 'object' ? s.codex : { entries: {} },
  }),
  // 5 -> 6：新增轻量成就进度 achievements；旧档好感度下限 -100 收敛钳制至新下限 -50
  5: (s) => {
    const rawNpcs = (s.npcs && typeof s.npcs === 'object' ? s.npcs : {}) as Record<string, Record<string, unknown>>;
    const npcs: Record<string, unknown> = {};
    for (const [id, npc] of Object.entries(rawNpcs)) {
      if (!npc || typeof npc !== 'object') continue;
      const affection = typeof npc.affection === 'number' ? Math.max(-50, Math.min(100, Math.round(npc.affection))) : 0;
      npcs[id] = { ...npc, affection, permanentlyRemoved: Boolean(npc.permanentlyRemoved) };
    }
    return {
      ...s,
      schemaVersion: 6,
      npcs,
      achievements: s.achievements && typeof s.achievements === 'object' ? s.achievements : {},
    };
  },
};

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
  constructor(
    private readonly storage: StorageAdapter,
    private readonly reg: ContentRegistry,
  ) {}

  private key(slotId: string): string {
    return `save:${slotId}`;
  }

  save(slotId: string, state: GameState, label?: string): SaveEnvelope {
    const envelope: SaveEnvelope = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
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
      state: structuredClone(state),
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
        return { slotId, exists: true, error: (err as Error).message };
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
    const envelope = SaveEnvelopeSchema.parse(raw);
    let stateRecord = envelope.state as Record<string, unknown>;
    let version = envelope.schemaVersion;

    while (version < CURRENT_SCHEMA_VERSION) {
      const step = SAVE_MIGRATIONS[version];
      if (!step) throw new Error(this.reg.t('ui.save.err_migration_missing', { version }));
      stateRecord = step(stateRecord);
      version = Number(stateRecord.schemaVersion);
    }
    if (version > CURRENT_SCHEMA_VERSION) {
      throw new Error(this.reg.t('ui.save.err_too_new', { version }));
    }

    const state = validateState ? GameStateSchema.parse(stateRecord) : (stateRecord as unknown as GameState);
    if (validateState && !this.reg.nodes.has(state.locationId)) {
      throw new Error(this.reg.t('ui.save.err_node_missing', { nodeId: state.locationId }));
    }
    return { ...envelope, schemaVersion: version, state };
  }
}
