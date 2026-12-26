import type { GameState } from '../types';
import type { NpcRuntimeState } from '../npc/types';

export type AttitudeStageId = 'friend' | 'above_friend' | 'like' | 'adore';
export type AttitudeCapId = 'cap_friend_60' | 'cap_like_95' | 'cap_above_70';
export type StageId = AttitudeStageId;
export type CapId = AttitudeCapId;

export const ATTITUDE_MIN = 0;
export const ATTITUDE_MAX = 100;

export const ATTITUDE_CAP_IDS: readonly AttitudeCapId[] = [
  'cap_friend_60',
  'cap_like_95',
  'cap_above_70',
];

export const ATTITUDE_CAP_HINT_KEYS: Partial<Record<AttitudeCapId, string>> = {
  cap_friend_60: 'attitude.cap_hint.cap_friend_60',
  cap_like_95: 'attitude.cap_hint.cap_like_95',
  cap_above_70: 'attitude.cap_hint.cap_friend_60',
};

export interface AttitudeStageConfig {
  id: AttitudeStageId;
  min: number;
  max: number;
  labelKey: string;
  /** 正向变化倍率（如 1.15 表示 +15%） */
  gainMultiplier: number;
  /** 负向变化倍率（如 1.35 表示扣减 +35%） */
  lossMultiplier: number;
  /** 每日跨天自然衰减（0 表示不衰减） */
  dailyDecay: number;
  /** 自然衰减下限（绝不降阶） */
  decayFloor: number;
  /** 可选子阶段标签（用于朋友阶段 0~19 / 20~39 / 40~60 细分） */
  subLabels?: ReadonlyArray<{ min: number; max: number; labelKey: string }>;
  /** 该阶段可达到的展示上限（用于进度条分母） */
  displayCap: number;
  /** 离开/触及该阶段边界时是否需要指定上限解锁 */
  boundaryCapId?: AttitudeCapId;
}

export const ATTITUDE_SUB_LABELS = {
  stranger: 'attitude.stages.stranger',
  acquaintance: 'attitude.stages.acquaintance',
  friend: 'attitude.stages.friend',
} as const;

export const DEFAULT_ATTITUDE_STAGES: readonly AttitudeStageConfig[] = [
  {
    id: 'friend',
    min: 0,
    max: 60,
    labelKey: 'attitude.stages.friend',
    gainMultiplier: 1,
    lossMultiplier: 1,
    dailyDecay: 0,
    decayFloor: 0,
    displayCap: 60,
    boundaryCapId: 'cap_friend_60',
    subLabels: [
      { min: 0, max: 19, labelKey: ATTITUDE_SUB_LABELS.stranger },
      { min: 20, max: 39, labelKey: ATTITUDE_SUB_LABELS.acquaintance },
      { min: 40, max: 60, labelKey: ATTITUDE_SUB_LABELS.friend },
    ],
  },
  {
    id: 'above_friend',
    min: 60,
    max: 70,
    labelKey: 'attitude.stages.above_friend',
    gainMultiplier: 1.15,
    lossMultiplier: 1,
    dailyDecay: 2,
    decayFloor: 60,
    displayCap: 70,
    boundaryCapId: 'cap_above_70',
  },
  {
    id: 'like',
    min: 70,
    max: 95,
    labelKey: 'attitude.stages.like',
    gainMultiplier: 0.65,
    lossMultiplier: 1.35,
    dailyDecay: 0,
    decayFloor: 70,
    displayCap: 95,
    boundaryCapId: 'cap_like_95',
  },
  {
    id: 'adore',
    min: 95,
    max: 100,
    labelKey: 'attitude.stages.adore',
    gainMultiplier: 0.65,
    lossMultiplier: 1.35,
    dailyDecay: 0,
    decayFloor: 95,
    displayCap: 100,
  },
];

export interface AttitudeConfig {
  stages: readonly AttitudeStageConfig[];
  /** 可选：是否把 cap_above_70 作为 70 分界的实际锁（默认关闭，仅预留锁位） */
  requireCapAbove70?: boolean;
  maxValue: number;
}

export const DEFAULT_ATTITUDE_CONFIG: AttitudeConfig = {
  stages: DEFAULT_ATTITUDE_STAGES,
  requireCapAbove70: false,
  maxValue: ATTITUDE_MAX,
};

/** 默认基准配置的常见别名导出 */
export const ATTITUDE_STAGES = DEFAULT_ATTITUDE_STAGES;
export const ATTITUDE_CONFIG = DEFAULT_ATTITUDE_CONFIG;

/** 按 NPC 覆写配置表（可整体覆写或只覆写某一阶段字段） */
export interface AttitudeNpcOverride {
  stages?: Partial<Record<AttitudeStageId, Partial<AttitudeStageConfig>>>;
  requireCapAbove70?: boolean;
  maxValue?: number;
}

export const ATTITUDE_NPC_OVERRIDES: Record<string, AttitudeNpcOverride> = {};

export function registerAttitudeConfigOverride(npcId: string, override: AttitudeNpcOverride): void {
  ATTITUDE_NPC_OVERRIDES[npcId] = override;
}

export function resetAttitudeConfigOverrides(): void {
  for (const k of Object.keys(ATTITUDE_NPC_OVERRIDES)) delete ATTITUDE_NPC_OVERRIDES[k];
}

export function getAttitudeConfig(npcId?: string): AttitudeConfig {
  const override = npcId ? ATTITUDE_NPC_OVERRIDES[npcId] : undefined;
  if (!override) return DEFAULT_ATTITUDE_CONFIG;
  const stages = DEFAULT_ATTITUDE_STAGES.map((base) => {
    const patch = override.stages?.[base.id];
    if (!patch) return base;
    return {
      ...base,
      ...patch,
      subLabels: patch.subLabels ?? base.subLabels,
    };
  });
  return {
    stages,
    requireCapAbove70: override.requireCapAbove70 ?? DEFAULT_ATTITUDE_CONFIG.requireCapAbove70,
    maxValue: override.maxValue ?? DEFAULT_ATTITUDE_CONFIG.maxValue,
  };
}

export function getAttitudeStageConfig(stageId: AttitudeStageId, config?: AttitudeConfig): AttitudeStageConfig {
  const cfg = config ?? DEFAULT_ATTITUDE_CONFIG;
  return cfg.stages.find((s) => s.id === stageId) ?? cfg.stages[0];
}

export function createDefaultUnlockedCaps(): Record<string, boolean> {
  return { cap_friend_60: false, cap_like_95: false };
}

export function ensureUnlockedCaps(caps: Record<string, boolean> | undefined): Record<string, boolean> {
  const base = caps && typeof caps === 'object' ? { ...caps } : {};
  if (typeof base.cap_friend_60 !== 'boolean') base.cap_friend_60 = false;
  if (typeof base.cap_like_95 !== 'boolean') base.cap_like_95 = false;
  return base;
}

export function clampAttitude(value: number, config?: AttitudeConfig): number {
  if (!Number.isFinite(value)) return 0;
  const max = config?.maxValue ?? ATTITUDE_MAX;
  return Math.max(ATTITUDE_MIN, Math.min(max, value));
}

function roundAttitude(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** 当前可突破的最高值上限（未解锁 60 锁 → 60；解锁 60 未解锁 95 锁 → 95；全解锁 → 100） */
export function getEffectiveAttitudeCap(
  unlockedCaps: Record<string, boolean> | undefined,
  config?: AttitudeConfig,
): number {
  const caps = ensureUnlockedCaps(unlockedCaps);
  const cfg = config ?? DEFAULT_ATTITUDE_CONFIG;
  if (!caps.cap_friend_60) return 60;
  if (cfg.requireCapAbove70 && caps.cap_above_70 !== true) return 70;
  if (!caps.cap_like_95) return 95;
  return cfg.maxValue;
}

/**
 * 阶段解析（上限锁感知）：
 * - 未解锁 60 锁时，值达到 60 仍停留在 friend；
 * - 解锁 60 锁后达到 60 进入 above_friend；达到 70 自然进入 like；
 * - 未解锁 95 锁时，值达到 95 仍停留在 like；解锁后达到 95 进入 adore。
 */
export function getAttitudeStageId(
  value: number,
  unlockedCaps?: Record<string, boolean>,
  config?: AttitudeConfig,
): AttitudeStageId {
  const caps = ensureUnlockedCaps(unlockedCaps);
  const cfg = config ?? DEFAULT_ATTITUDE_CONFIG;
  const capLimit = getEffectiveAttitudeCap(caps, cfg);
  const v = Math.min(capLimit, clampAttitude(value, cfg));
  const aboveMin = getAttitudeStageConfig('above_friend', cfg).min;
  const likeMin = getAttitudeStageConfig('like', cfg).min;
  const adoreMin = getAttitudeStageConfig('adore', cfg).min;
  if (v >= adoreMin) return caps.cap_like_95 ? 'adore' : 'like';
  if (v >= likeMin) {
    if (cfg.requireCapAbove70 && caps.cap_above_70 !== true) return 'above_friend';
    return 'like';
  }
  if (v >= aboveMin) return caps.cap_friend_60 ? 'above_friend' : 'friend';
  return 'friend';
}

export function getAttitudeStageRank(stageId: AttitudeStageId): number {
  return ['friend', 'above_friend', 'like', 'adore'].indexOf(stageId);
}

export const getAttitudeStage = getAttitudeStageId;
export const resolveAttitudeStage = getAttitudeStageId;

/** 当前细分显示标签 key：朋友阶段按数值显示 陌生/熟识/朋友，其余显示阶段名 */
export function getAttitudeLabelKey(
  value: number,
  unlockedCaps?: Record<string, boolean>,
  config?: AttitudeConfig,
): string {
  const cfg = config ?? DEFAULT_ATTITUDE_CONFIG;
  const v = clampAttitude(value, cfg);
  const stage = getAttitudeStageId(v, unlockedCaps, cfg);
  const stageCfg = getAttitudeStageConfig(stage, cfg);
  if (stage === 'friend' && stageCfg.subLabels && stageCfg.subLabels.length > 0) {
    const shown = Math.floor(v);
    for (const sub of stageCfg.subLabels) {
      if (shown >= sub.min && shown <= sub.max) return sub.labelKey;
    }
    return stageCfg.subLabels[stageCfg.subLabels.length - 1].labelKey;
  }
  return stageCfg.labelKey;
}

export interface AttitudeDisplayInfo {
  raw: number;
  value: number;
  stageId: AttitudeStageId;
  stageLabelKey: string;
  labelKey: string;
  cap: number;
  capLimit: number;
  percent: number;
  lockedCap: AttitudeCapId | null;
  hintKey: string | null;
}

export function getAttitudeDisplayInfo(runtime: NpcRuntimeState, config?: AttitudeConfig): AttitudeDisplayInfo {
  const cfg = config ?? getAttitudeConfig(runtime.id);
  const caps = ensureUnlockedCaps(runtime.unlockedCaps);
  const raw = typeof runtime.attitude === 'number'
    ? runtime.attitude
    : typeof runtime.affection === 'number'
      ? runtime.affection
      : 0;
  const value = clampAttitude(raw, cfg);
  const stageId = getAttitudeStageId(value, caps, cfg);
  const stageCfg = getAttitudeStageConfig(stageId, cfg);
  const labelKey = getAttitudeLabelKey(value, caps, cfg);

  let lockedCap: AttitudeCapId | null = null;
  if (!caps.cap_friend_60 && value >= 60) lockedCap = 'cap_friend_60';
  else if (!caps.cap_like_95 && value >= 95) lockedCap = 'cap_like_95';
  else if (cfg.requireCapAbove70 && caps.cap_above_70 !== true && value >= 70) lockedCap = 'cap_above_70';

  const cap = lockedCap
    ? lockedCap === 'cap_friend_60'
      ? 60
      : lockedCap === 'cap_like_95'
        ? 95
        : 70
    : stageCfg.displayCap;
  const capLimit = getEffectiveAttitudeCap(caps, cfg);
  const percent = cap > 0 ? Math.max(0, Math.min(100, (value / cap) * 100)) : 0;
  return {
    raw,
    value: Math.floor(value),
    stageId,
    stageLabelKey: stageCfg.labelKey,
    labelKey,
    cap,
    capLimit,
    percent,
    lockedCap,
    hintKey: lockedCap ? ATTITUDE_CAP_HINT_KEYS[lockedCap] ?? null : null,
  };
}

export interface AttitudeRuntimeFields {
  attitude: number;
  affection: number;
  attitudeStage: AttitudeStageId;
  relationship: AttitudeStageId;
  unlockedCaps: Record<string, boolean>;
}

export function deriveAttitudeRuntimeFields(
  attitude: number,
  unlockedCaps?: Record<string, boolean>,
  config?: AttitudeConfig,
): AttitudeRuntimeFields {
  const cfg = config ?? DEFAULT_ATTITUDE_CONFIG;
  const caps = ensureUnlockedCaps(unlockedCaps);
  const value = roundAttitude(Math.min(getEffectiveAttitudeCap(caps, cfg), clampAttitude(attitude, cfg)));
  const stage = getAttitudeStageId(value, caps, cfg);
  return {
    attitude: value,
    affection: Math.floor(value),
    attitudeStage: stage,
    relationship: stage,
    unlockedCaps: caps,
  };
}

/** 将运行时的 affection/relationship 等镜像字段与 canonical attitude 同步 */
export function refreshAttitudeRuntime(runtime: NpcRuntimeState, config?: AttitudeConfig): void {
  const cfg = config ?? getAttitudeConfig(runtime.id);
  const caps = ensureUnlockedCaps(runtime.unlockedCaps);
  const raw = typeof runtime.attitude === 'number'
    ? runtime.attitude
    : typeof runtime.affection === 'number'
      ? runtime.affection
      : 0;
  const value = roundAttitude(Math.min(getEffectiveAttitudeCap(caps, cfg), clampAttitude(raw, cfg)));
  runtime.unlockedCaps = caps;
  runtime.attitude = value;
  runtime.affection = Math.floor(value);
  const stage = getAttitudeStageId(value, caps, cfg);
  runtime.attitudeStage = stage;
  runtime.relationship = stage;
}

export interface AttitudeModifyOptions {
  canDemote?: boolean;
  source?: string;
}

export interface AttitudeChangeResult {
  npcId: string;
  before: number;
  after: number;
  delta: number;
  beforeStage: AttitudeStageId;
  afterStage: AttitudeStageId;
  stageChanged: boolean;
  promoted: boolean;
  demoted: boolean;
  capRelocked: AttitudeCapId[];
  unlockedCaps: Record<string, boolean>;
}

function recordRelockBaselines(runtime: NpcRuntimeState, capId: AttitudeCapId): void {
  runtime.flags ??= {};
  for (const rule of ATTITUDE_UNLOCK_RULES) {
    if (rule.npcId !== runtime.id || rule.capId !== capId || rule.kind !== 'counter' || !rule.counterKey) continue;
    runtime.flags[`attitude_counter_relocked_${rule.id}`] = true;
    runtime.flags[`attitude_counter_base_${rule.id}`] = getAttitudeCounterFromRuntime(runtime, rule.counterKey);
  }
}

function getAttitudeCounterFromRuntime(runtime: NpcRuntimeState, key: string): number {
  const value = runtime.flags?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** 对运行时应用一次态度增减（正数按当前阶段增益倍率，负数按当前阶段减损倍率） */
export function applyAttitudeDelta(
  runtime: NpcRuntimeState,
  rawDelta: number,
  options: AttitudeModifyOptions = {},
  config?: AttitudeConfig,
): AttitudeChangeResult {
  const cfg = config ?? getAttitudeConfig(runtime.id);
  const caps = ensureUnlockedCaps(runtime.unlockedCaps);
  const before = roundAttitude(clampAttitude(
    typeof runtime.attitude === 'number'
      ? runtime.attitude
      : typeof runtime.affection === 'number'
        ? runtime.affection
        : 0,
    cfg,
  ));
  const beforeStage = getAttitudeStageId(before, caps, cfg);
  const stageCfg = getAttitudeStageConfig(beforeStage, cfg);
  let next = before;
  const capRelocked: AttitudeCapId[] = [];

  if (rawDelta > 0) {
    const capLimit = getEffectiveAttitudeCap(caps, cfg);
    next = Math.min(capLimit, before + rawDelta * stageCfg.gainMultiplier);
  } else if (rawDelta < 0) {
    const lost = rawDelta * stageCfg.lossMultiplier;
    if (options.canDemote) {
      next = before + lost;
      if (next < 60 && caps.cap_friend_60 === true) {
        caps.cap_friend_60 = false;
        capRelocked.push('cap_friend_60');
        recordRelockBaselines(runtime, 'cap_friend_60');
      }
      next = Math.max(ATTITUDE_MIN, next);
    } else {
      next = Math.max(stageCfg.min, before + lost);
    }
  }
  next = roundAttitude(clampAttitude(next, cfg));

  runtime.unlockedCaps = caps;
  runtime.attitude = next;
  runtime.affection = Math.floor(next);
  const afterStage = getAttitudeStageId(next, caps, cfg);
  runtime.attitudeStage = afterStage;
  runtime.relationship = afterStage;

  const rankBefore = getAttitudeStageRank(beforeStage);
  const rankAfter = getAttitudeStageRank(afterStage);
  return {
    npcId: runtime.id,
    before,
    after: next,
    delta: roundAttitude(next - before),
    beforeStage,
    afterStage,
    stageChanged: beforeStage !== afterStage,
    promoted: rankAfter > rankBefore,
    demoted: rankAfter < rankBefore,
    capRelocked,
    unlockedCaps: { ...caps },
  };
}

/** 直接设置态度值（如旧效果 set）：遵循当前已解锁上限，不触发倍率 */
export function setNpcAttitude(
  runtime: NpcRuntimeState,
  value: number,
  config?: AttitudeConfig,
): AttitudeChangeResult {
  const cfg = config ?? getAttitudeConfig(runtime.id);
  const caps = ensureUnlockedCaps(runtime.unlockedCaps);
  const before = roundAttitude(clampAttitude(
    typeof runtime.attitude === 'number' ? runtime.attitude : runtime.affection ?? 0,
    cfg,
  ));
  const beforeStage = getAttitudeStageId(before, caps, cfg);
  const capLimit = getEffectiveAttitudeCap(caps, cfg);
  const next = roundAttitude(Math.min(capLimit, clampAttitude(value, cfg)));
  runtime.unlockedCaps = caps;
  runtime.attitude = next;
  runtime.affection = Math.floor(next);
  const afterStage = getAttitudeStageId(next, caps, cfg);
  runtime.attitudeStage = afterStage;
  runtime.relationship = afterStage;
  const rankBefore = getAttitudeStageRank(beforeStage);
  const rankAfter = getAttitudeStageRank(afterStage);
  return {
    npcId: runtime.id,
    before,
    after: next,
    delta: roundAttitude(next - before),
    beforeStage,
    afterStage,
    stageChanged: beforeStage !== afterStage,
    promoted: rankAfter > rankBefore,
    demoted: rankAfter < rankBefore,
    capRelocked: [],
    unlockedCaps: { ...caps },
  };
}

export interface UnlockCapResult {
  npcId: string;
  capId: AttitudeCapId;
  newlyUnlocked: boolean;
  beforeStage: AttitudeStageId;
  afterStage: AttitudeStageId;
  stageChanged: boolean;
}

/** 仅解锁指定的单个上限位，绝不顺延解锁其它上限 */
export function unlockNpcCapRuntime(
  runtime: NpcRuntimeState,
  capId: AttitudeCapId,
  config?: AttitudeConfig,
): UnlockCapResult {
  const cfg = config ?? getAttitudeConfig(runtime.id);
  const caps = ensureUnlockedCaps(runtime.unlockedCaps);
  const value = roundAttitude(clampAttitude(
    typeof runtime.attitude === 'number' ? runtime.attitude : runtime.affection ?? 0,
    cfg,
  ));
  const beforeStage = getAttitudeStageId(value, caps, cfg);
  const wasUnlocked = caps[capId] === true;
  if (!wasUnlocked) caps[capId] = true;
  runtime.unlockedCaps = caps;
  runtime.attitude = value;
  runtime.affection = Math.floor(value);
  const afterStage = getAttitudeStageId(value, caps, cfg);
  runtime.attitudeStage = afterStage;
  runtime.relationship = afterStage;
  return {
    npcId: runtime.id,
    capId,
    newlyUnlocked: !wasUnlocked,
    beforeStage,
    afterStage,
    stageChanged: beforeStage !== afterStage,
  };
}

/** 每日自然衰减：仅对存活且当前阶段 dailyDecay>0 的 NPC 生效，严格不低于阶段下限、绝不降阶 */
export function applyDailyAttitudeDecay(
  runtime: NpcRuntimeState,
  days = 1,
  config?: AttitudeConfig,
): { changed: boolean; before: number; after: number } {
  const cfg = config ?? getAttitudeConfig(runtime.id);
  if (!runtime || runtime.status === 'dead' || runtime.permanentlyRemoved) {
    return { changed: false, before: runtime?.attitude ?? 0, after: runtime?.attitude ?? 0 };
  }
  const caps = ensureUnlockedCaps(runtime.unlockedCaps);
  const before = roundAttitude(clampAttitude(
    typeof runtime.attitude === 'number' ? runtime.attitude : runtime.affection ?? 0,
    cfg,
  ));
  let current = before;
  for (let d = 0; d < Math.max(0, Math.floor(days)); d++) {
    const stage = getAttitudeStageId(current, caps, cfg);
    const stageCfg = getAttitudeStageConfig(stage, cfg);
    if (stageCfg.dailyDecay <= 0) break;
    const floor = Math.max(stageCfg.min, stageCfg.decayFloor);
    const next = Math.max(floor, current - stageCfg.dailyDecay);
    if (next >= current) break;
    current = roundAttitude(next);
  }
  if (current !== before) {
    runtime.attitude = current;
    runtime.affection = Math.floor(current);
    const stage = getAttitudeStageId(current, caps, cfg);
    runtime.attitudeStage = stage;
    runtime.relationship = stage;
  }
  return { changed: current !== before, before, after: current };
}

/* ================= 态度计数（如长谈次数 / 高危探索共同撤离） ================= */

export function getAttitudeCounter(state: GameState, runtime: NpcRuntimeState, counterKey: string): number {
  if (counterKey === 'noahDeepTalkCount' && typeof state.noahDeepTalkCount === 'number' && state.noahDeepTalkCount > 0) {
    return state.noahDeepTalkCount;
  }
  if (counterKey === 'noahCoopSurviveCount' && typeof state.noahCoopSurviveCount === 'number' && state.noahCoopSurviveCount > 0) {
    return state.noahCoopSurviveCount;
  }
  const fromPlayer = state.player?.flags?.[counterKey];
  if (typeof fromPlayer === 'number' && fromPlayer > 0) return fromPlayer;
  const fromRuntime = runtime.flags?.[counterKey];
  if (typeof fromRuntime === 'number' && fromRuntime > 0) return fromRuntime;
  return 0;
}

export function setAttitudeCounter(
  state: GameState,
  runtime: NpcRuntimeState,
  counterKey: string,
  value: number,
): void {
  const normalized = Math.max(0, Math.floor(value));
  runtime.flags ??= {};
  runtime.flags[counterKey] = normalized;
  if (state.player) {
    state.player.flags ??= {};
    state.player.flags[counterKey] = normalized;
  }
  if (counterKey === 'noahDeepTalkCount') state.noahDeepTalkCount = normalized;
  if (counterKey === 'noahCoopSurviveCount') state.noahCoopSurviveCount = normalized;
}

/* ================= 态度上限解锁规则注册表 ================= */

export interface AttitudeUnlockRule {
  id: string;
  npcId: string;
  capId: AttitudeCapId;
  kind: 'flag' | 'counter';
  /** 一次性事件标记（flag 类） */
  flagKey?: string;
  /** 可重复累计计数（counter 类） */
  counterKey?: string;
  /** 初始所需累计次数 */
  threshold?: number;
  /** 因降阶被重新上锁后所需再次累计的次数（缺省回退 threshold） */
  relockThreshold?: number;
}

export const ATTITUDE_UNLOCK_RULES: AttitudeUnlockRule[] = [
  {
    id: 'noah_friend60_dress_morning',
    npcId: 'noah',
    capId: 'cap_friend_60',
    kind: 'flag',
    flagKey: 'noah_dress_morning_done',
  },
  {
    id: 'noah_friend60_visit_home',
    npcId: 'noah',
    capId: 'cap_friend_60',
    kind: 'flag',
    flagKey: 'noah_visit_home_done',
  },
  {
    id: 'noah_friend60_deep_talk',
    npcId: 'noah',
    capId: 'cap_friend_60',
    kind: 'counter',
    counterKey: 'noahDeepTalkCount',
    threshold: 3,
    relockThreshold: 2,
  },
  {
    id: 'noah_friend60_coop_survive',
    npcId: 'noah',
    capId: 'cap_friend_60',
    kind: 'counter',
    counterKey: 'noahCoopSurviveCount',
    threshold: 2,
    relockThreshold: 2,
  },
];

export function registerAttitudeUnlockRule(rule: AttitudeUnlockRule): void {
  const idx = ATTITUDE_UNLOCK_RULES.findIndex((r) => r.id === rule.id);
  if (idx >= 0) ATTITUDE_UNLOCK_RULES[idx] = rule;
  else ATTITUDE_UNLOCK_RULES.push(rule);
}

export function removeAttitudeUnlockRule(ruleId: string): void {
  const idx = ATTITUDE_UNLOCK_RULES.findIndex((r) => r.id === ruleId);
  if (idx >= 0) ATTITUDE_UNLOCK_RULES.splice(idx, 1);
}

export interface ProcessUnlockRulesResult {
  newlyUnlockedCaps: AttitudeCapId[];
  consumedRuleIds: string[];
  unlockedByRule: Array<{ ruleId: string; npcId: string; capId: AttitudeCapId }>;
}

function flagIsSet(state: GameState, runtime: NpcRuntimeState, key: string): boolean {
  const pv = state.player?.flags?.[key];
  if (pv === true || (typeof pv === 'number' && pv !== 0) || (typeof pv === 'string' && pv.length > 0)) return true;
  const wv = state.flags?.[key];
  if (wv === true || (typeof wv === 'number' && wv !== 0) || (typeof wv === 'string' && wv.length > 0)) return true;
  const rv = runtime.flags?.[key];
  if (rv === true || (typeof rv === 'number' && rv !== 0) || (typeof rv === 'string' && rv.length > 0)) return true;
  return false;
}

/** 只读检查是否存在已满足但尚未解锁的上限规则（供状态同步层避免无意义写入） */
export function hasReadyAttitudeUnlockRule(state: GameState): boolean {
  for (const rule of ATTITUDE_UNLOCK_RULES) {
    const runtime = state.npcs?.[rule.npcId];
    if (!runtime) continue;
    const caps = ensureUnlockedCaps(runtime.unlockedCaps);
    if (caps[rule.capId] === true) continue;
    if (rule.kind === 'flag') {
      if (!rule.flagKey) continue;
      if (runtime.flags?.[`attitude_rule_fired_${rule.id}`] === true) continue;
      if (flagIsSet(state, runtime, rule.flagKey)) return true;
    } else if (rule.kind === 'counter' && rule.counterKey) {
      const count = getAttitudeCounter(state, runtime, rule.counterKey);
      const relocked = runtime.flags?.[`attitude_counter_relocked_${rule.id}`] === true;
      const base = Number(runtime.flags?.[`attitude_counter_base_${rule.id}`] ?? 0);
      const threshold = rule.threshold ?? 1;
      const needed = relocked ? base + (rule.relockThreshold ?? threshold) : threshold;
      if (count >= needed) return true;
    }
  }
  return false;
}

/** 检查并执行所有满足条件的态度上限解锁规则（一次性 flag 规则会被消费，重复计数规则支持降阶后重置基线） */
export function processAttitudeUnlockRules(
  state: GameState,
  npcId?: string,
  config?: AttitudeConfig,
): ProcessUnlockRulesResult {
  const result: ProcessUnlockRulesResult = {
    newlyUnlockedCaps: [],
    consumedRuleIds: [],
    unlockedByRule: [],
  };
  for (const rule of ATTITUDE_UNLOCK_RULES) {
    if (npcId && rule.npcId !== npcId) continue;
    const runtime = state.npcs?.[rule.npcId];
    if (!runtime) continue;
    const cfg = config ?? getAttitudeConfig(rule.npcId);
    runtime.flags ??= {};
    const caps = ensureUnlockedCaps(runtime.unlockedCaps);
    runtime.unlockedCaps = caps;

    if (rule.kind === 'flag') {
      if (!rule.flagKey) continue;
      const firedKey = `attitude_rule_fired_${rule.id}`;
      if (runtime.flags[firedKey] === true) continue;
      if (!flagIsSet(state, runtime, rule.flagKey)) continue;
      runtime.flags[firedKey] = true;
      result.consumedRuleIds.push(rule.id);
      if (caps[rule.capId] !== true) {
        const unlockRes = unlockNpcCapRuntime(runtime, rule.capId, cfg);
        if (unlockRes.newlyUnlocked) {
          result.newlyUnlockedCaps.push(rule.capId);
          result.unlockedByRule.push({ ruleId: rule.id, npcId: rule.npcId, capId: rule.capId });
        }
      }
      continue;
    }

    if (rule.kind === 'counter') {
      if (!rule.counterKey) continue;
      const count = getAttitudeCounter(state, runtime, rule.counterKey);
      // 直接改 flags 时也把计数镜像到统一字段，保证状态单一可读
      if (
        count > 0 &&
        ((rule.counterKey === 'noahDeepTalkCount' && state.noahDeepTalkCount !== count) ||
          (rule.counterKey === 'noahCoopSurviveCount' && state.noahCoopSurviveCount !== count) ||
          runtime.flags[rule.counterKey] !== count)
      ) {
        setAttitudeCounter(state, runtime, rule.counterKey, count);
      }
      const relocked = runtime.flags[`attitude_counter_relocked_${rule.id}`] === true;
      const base = Number(runtime.flags[`attitude_counter_base_${rule.id}`] ?? 0);
      const baseThreshold = rule.threshold ?? 1;
      const needed = relocked ? base + (rule.relockThreshold ?? baseThreshold) : baseThreshold;
      if (count < needed) continue;
      if (caps[rule.capId] !== true) {
        const unlockRes = unlockNpcCapRuntime(runtime, rule.capId, cfg);
        if (unlockRes.newlyUnlocked) {
          result.newlyUnlockedCaps.push(rule.capId);
          result.unlockedByRule.push({ ruleId: rule.id, npcId: rule.npcId, capId: rule.capId });
        }
      }
    }
  }
  return result;
}

/* ================= 兼容便捷入口：绑定当前活动状态后可按 (npcId, rawDelta, options) 调用 ================= */

let activeAttitudeState: GameState | null = null;

export function setActiveAttitudeState(state: GameState | null): void {
  activeAttitudeState = state;
}

export function modifyNpcAttitude(
  state: GameState,
  npcId: string,
  rawDelta: number,
  options?: AttitudeModifyOptions,
  config?: AttitudeConfig,
): AttitudeChangeResult | null;
export function modifyNpcAttitude(
  npcId: string,
  rawDelta: number,
  options?: AttitudeModifyOptions,
): AttitudeChangeResult | null;
export function modifyNpcAttitude(
  stateOrNpcId: GameState | string,
  npcIdOrDelta: string | number,
  rawDeltaOrOptions?: number | AttitudeModifyOptions,
  maybeOptions?: AttitudeModifyOptions,
  config?: AttitudeConfig,
): AttitudeChangeResult | null {
  let state: GameState | null = null;
  let npcId: string;
  let rawDelta: number;
  let options: AttitudeModifyOptions;
  if (typeof stateOrNpcId === 'string') {
    state = activeAttitudeState;
    npcId = stateOrNpcId;
    rawDelta = Number(npcIdOrDelta);
    options = (rawDeltaOrOptions as AttitudeModifyOptions) ?? {};
  } else {
    state = stateOrNpcId;
    npcId = String(npcIdOrDelta);
    rawDelta = Number(rawDeltaOrOptions);
    options = maybeOptions ?? {};
  }
  const runtime = state?.npcs?.[npcId];
  if (!runtime) return null;
  return applyAttitudeDelta(runtime, rawDelta, options, config ?? getAttitudeConfig(npcId));
}

export function unlockNpcCap(npcId: string, capId: AttitudeCapId, config?: AttitudeConfig): UnlockCapResult | null {
  const runtime = activeAttitudeState?.npcs?.[npcId];
  if (!runtime) return null;
  return unlockNpcCapRuntime(runtime, capId, config ?? getAttitudeConfig(npcId));
}

export function onDayAdvance(days = 1, config?: AttitudeConfig): void {
  const state = activeAttitudeState;
  if (!state) return;
  for (const runtime of Object.values(state.npcs ?? {})) {
    if (!runtime) continue;
    applyDailyAttitudeDecay(runtime, days, config ?? getAttitudeConfig(runtime.id));
  }
}
