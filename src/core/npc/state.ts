import type { GameState } from '../types';
import type { NpcDefinition, NpcRelationship, NpcRuntimeState } from './types';
import {
  ATTITUDE_MAX,
  ATTITUDE_MIN,
  createDefaultUnlockedCaps,
  ensureUnlockedCaps,
  getAttitudeConfig,
  getAttitudeStageId,
  getEffectiveAttitudeCap,
  refreshAttitudeRuntime,
  type AttitudeCapId,
} from '../relationship/AttitudeSystem';

/** 旧常量保留导出（新态度值范围为 0~100） */
export const NPC_AFFECTION_MIN = ATTITUDE_MIN;
export const NPC_AFFECTION_MAX = ATTITUDE_MAX;

export function clampNpcAffection(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(ATTITUDE_MIN, Math.min(ATTITUDE_MAX, value));
}

/**
 * 阶段阈值（兼容旧函数名）：
 * 不传 unlockedCaps 时按纯数值区间返回态度阶段（60=above_friend, 70=like, 95=adore）。
 */
export function relationshipForAffection(
  value: number,
  _romanceable = true,
  unlockedCaps?: Record<string, boolean>,
): NpcRelationship {
  const caps = unlockedCaps ?? { cap_friend_60: true, cap_like_95: true };
  return getAttitudeStageId(value, caps);
}

export function createNpcRuntimeState(def: NpcDefinition): NpcRuntimeState {
  const caps = createDefaultUnlockedCaps();
  const initial = clampNpcAffection(def.initialAffection ?? 0);
  const runtime: NpcRuntimeState = {
    id: def.id,
    met: false,
    attitude: initial,
    attitudeStage: 'friend',
    unlockedCaps: caps,
    affection: Math.floor(initial),
    relationship: 'friend',
    isCompanion: false,
    status: 'normal',
    permanentlyRemoved: false,
    flags: {},
  };
  refreshAttitudeRuntime(runtime, getAttitudeConfig(def.id));
  return runtime;
}

/**
 * 同步态度阶段与旧镜像字段（affection / relationship）。
 * 若 NPC 运行时尚未有 attitude，则从旧存档 affection 或定义初始值迁移。
 */
export function refreshNpcRelationship(def: NpcDefinition | undefined, runtime: NpcRuntimeState): NpcRuntimeState {
  const npcId = runtime.id || def?.id;
  const config = getAttitudeConfig(npcId);
  if (typeof runtime.attitude !== 'number') {
    const legacyAffection =
      typeof runtime.affection === 'number' ? runtime.affection : def?.initialAffection ?? 0;
    runtime.attitude = clampNpcAffection(legacyAffection);
  }
  runtime.unlockedCaps = ensureUnlockedCaps(runtime.unlockedCaps);
  // 旧存档迁移：若态度值超过当前已解锁上限，则截断到当前上限
  const effectiveCap = getEffectiveAttitudeCap(runtime.unlockedCaps, config);
  if (!Number.isFinite(runtime.attitude)) runtime.attitude = 0;
  if (runtime.attitude > effectiveCap) runtime.attitude = effectiveCap;
  refreshAttitudeRuntime(runtime, config);
  return runtime;
}

/** 补齐/修正单个 NPC 的运行时状态（旧存档迁移后的 hydration 也会走这里）。 */
export function ensureNpcRuntime(
  npcs: Record<string, NpcRuntimeState>,
  def: NpcDefinition,
): NpcRuntimeState {
  const existing = npcs[def.id];
  if (!existing) {
    const created = createNpcRuntimeState(def);
    npcs[def.id] = created;
    return created;
  }
  existing.id = def.id;
  existing.met = Boolean(existing.met);
  existing.isCompanion = Boolean(existing.isCompanion);
  if (!existing.status) existing.status = 'normal';
  existing.permanentlyRemoved = Boolean(existing.permanentlyRemoved);
  if (existing.permanentlyRemoved) {
    existing.isCompanion = false;
    if (existing.status === 'normal') existing.status = 'estranged';
  }
  if (existing.status === 'missing' || existing.status === 'dead' || existing.status === 'coma') {
    existing.isCompanion = false;
  }
  if (!existing.flags || typeof existing.flags !== 'object') existing.flags = {};
  existing.unlockedCaps = ensureUnlockedCaps(existing.unlockedCaps);
  if (typeof existing.attitude !== 'number') {
    const legacy = typeof existing.affection === 'number' ? existing.affection : def.initialAffection ?? 0;
    existing.attitude = clampNpcAffection(legacy);
  }
  refreshNpcRelationship(def, existing);
  return existing;
}

/** 指定 NPC 是否已永久离场（运行时标记或全局标记任一成立即视为离场） */
export function isNpcPermanentlyRemoved(state: GameState, npcId: string): boolean {
  return (
    state.npcs[npcId]?.permanentlyRemoved === true ||
    state.player.flags[`${npcId}_permanently_removed`] === true ||
    state.flags[`${npcId}_permanently_removed`] === true
  );
}

export function ensureAllNpcRuntimes(
  npcs: Record<string, NpcRuntimeState>,
  definitions: readonly NpcDefinition[],
): void {
  for (const def of definitions) ensureNpcRuntime(npcs, def);
}

/** 供其他模块使用：判断某上限是否解锁（类型安全包装） */
export function isAttitudeCapUnlocked(runtime: NpcRuntimeState, capId: AttitudeCapId): boolean {
  return ensureUnlockedCaps(runtime.unlockedCaps)[capId] === true;
}
