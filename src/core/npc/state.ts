import type { GameState } from '../types';
import type { NpcDefinition, NpcRelationship, NpcRuntimeState } from './types';

export const NPC_AFFECTION_MIN = -50;
export const NPC_AFFECTION_MAX = 100;

export function clampNpcAffection(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(NPC_AFFECTION_MIN, Math.min(NPC_AFFECTION_MAX, Math.round(value)));
}

/**
 * 好感阶段阈值：
 * - <= -20：disliked（讨厌）
 * - -19 ~ -1：stranger
 * - 0 ~ 29：acquaintance
 * - 30 ~ 59：friend
 * - 60 ~ 79：close
 * - >= 80 且 romanceable：partner（否则保持 close）
 */
export function relationshipForAffection(affection: number, romanceable: boolean): NpcRelationship {
  if (affection <= -20) return 'disliked';
  if (affection >= 80 && romanceable) return 'partner';
  if (affection >= 60) return 'close';
  if (affection >= 30) return 'friend';
  if (affection >= 0) return 'acquaintance';
  return 'stranger';
}

export function createNpcRuntimeState(def: NpcDefinition): NpcRuntimeState {
  return {
    id: def.id,
    met: false,
    affection: clampNpcAffection(def.initialAffection),
    relationship: 'stranger',
    isCompanion: false,
    status: 'normal',
    permanentlyRemoved: false,
    flags: {},
  };
}

export function refreshNpcRelationship(def: NpcDefinition | undefined, runtime: NpcRuntimeState): NpcRuntimeState {
  runtime.affection = clampNpcAffection(runtime.affection);
  runtime.relationship = !runtime.met && runtime.affection > -20
    ? 'stranger'
    : relationshipForAffection(runtime.affection, def?.romanceable ?? false);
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
  existing.affection = clampNpcAffection(
    typeof existing.affection === 'number' ? existing.affection : def.initialAffection,
  );
  existing.isCompanion = Boolean(existing.isCompanion);
  if (!existing.status) existing.status = 'normal';
  existing.permanentlyRemoved = Boolean(existing.permanentlyRemoved);
  if (existing.permanentlyRemoved) {
    existing.isCompanion = false;
    if (existing.status === 'normal') existing.status = 'estranged';
  }
  if (!existing.flags || typeof existing.flags !== 'object') existing.flags = {};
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
