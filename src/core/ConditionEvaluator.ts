import type { Condition, EventPayloadMap, EventType, GameState } from './types';
import type { ContentRegistry } from './Registry';
import { createNpcRuntimeState, isNpcPermanentlyRemoved } from './npc/state';
import { getNpcLocation } from './npc/schedule';
import { knowsSpell } from './systems/config';
import { getTideInfo } from './exploration/tide';
import { getAccessibleItemCount } from './itemRouting';
import { canBeginPartnership } from './relationship/PartnershipSystem';
import { academicSessionReason } from './systems/academics';
import { currentFestival, festivalActivityReason } from './systems/festivals';
import { encounterById, regionalEncounterCondition } from './systems/regionalEncounters';

function compare(actual: unknown, op: string, expected: unknown): boolean {
  switch (op) {
    case 'eq':
      return actual === expected;
    case 'neq':
      return actual !== expected;
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    default:
      return false;
  }
}

function getByPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc !== null && typeof acc === 'object') return (acc as Record<string, unknown>)[key];
    return undefined;
  }, obj);
}

export interface ConditionContext {
  state: GameState;
  /** 需要查询 NPC 定义（如 romanceable）时传入；纯状态条件可省略 */
  reg?: ContentRegistry;
  event?: { type: EventType; payload: EventPayloadMap[EventType] };
}

export function evaluateCondition(cond: Condition, ctx: ConditionContext): boolean {
  const { state, event } = ctx;
  if ('regionalEncounter' in cond) return regionalEncounterCondition(state, ctx.reg, cond.regionalEncounter);
  if ('all' in cond) return cond.all.every((c) => evaluateCondition(c, ctx));
  if ('any' in cond) return cond.any.some((c) => evaluateCondition(c, ctx));
  if ('not' in cond) return !evaluateCondition(cond.not, ctx);
  if ('stat' in cond) {
    const value = state.stats[cond.stat] ?? 0;
    return compare(value, cond.op, cond.value);
  }
  if ('hasTag' in cond) return state.tags.includes(cond.hasTag);
  if ('hasItem' in cond) return getAccessibleItemCount(state, cond.hasItem) >= (cond.count ?? 1);
  if ('hasEquipped' in cond) return Object.values(state.equipment ?? {}).some((item) => item?.itemId === cond.hasEquipped);
  if ('timedObjective' in cond) {
    const objective = state.timedObjectives?.[cond.timedObjective];
    if (!objective) return false;
    const wantStatus = cond.status ?? 'completed';
    if (objective.status !== wantStatus) return false;
    if (cond.completedBy && objective.completedBy !== cond.completedBy) return false;
    return true;
  }
  if ('flag' in cond) return compare(state.flags[cond.flag] ?? false, 'eq', cond.equals);
  if ('npcAffection' in cond || 'npcAttitude' in cond) {
    const npcId = 'npcAffection' in cond ? cond.npcAffection : cond.npcAttitude;
    const def = ctx.reg?.npcs.tryGet(npcId);
    const runtime = state.npcs[npcId] ?? (def ? createNpcRuntimeState(def) : undefined);
    const value = runtime ? (typeof runtime.attitude === 'number' ? runtime.attitude : runtime.affection) : 0;
    return runtime ? compare(value, cond.op, cond.value) : false;
  }
  if ('npcRomanceable' in cond) {
    const def = ctx.reg?.npcs.tryGet(cond.npcRomanceable);
    return (def?.romanceable ?? false) === (cond.equals ?? true);
  }
  if ('npcMet' in cond) return state.npcs[cond.npcMet]?.met === true;
  if ('festivalToday' in cond) return currentFestival(state.time)?.id === cond.festivalToday;
  if ('festivalActivity' in cond) return !festivalActivityReason(state, ctx.reg, cond.festivalActivity);
  if ('canBeginPartnership' in cond) return canBeginPartnership(state, ctx.reg, cond.canBeginPartnership);
  if ('academicSession' in cond) return !academicSessionReason(state, ctx.reg, cond.academicSession.courseId, cond.academicSession.mode);
  if ('partner' in cond) {
    const bond = state.partnerships?.partners[cond.partner];
    return !!bond && (cond.exposed === undefined || bond.exposed === cond.exposed);
  }
  if ('npcStatus' in cond) {
    const def = ctx.reg?.npcs.tryGet(cond.npcStatus);
    const runtime = state.npcs[cond.npcStatus] ?? (def ? createNpcRuntimeState(def) : undefined);
    return runtime ? runtime.status === cond.equals : false;
  }
  if ('npcAtLocation' in cond) {
    if (!ctx.reg) return false;
    return getNpcLocation(state, ctx.reg, cond.npcAtLocation) === cond.locationId;
  }
  if ('npcRemoved' in cond) {
    return isNpcPermanentlyRemoved(state, cond.npcRemoved) === (cond.equals ?? true);
  }
  if ('isCompanion' in cond) {
    const runtime = state.npcs[cond.isCompanion];
    return !isNpcPermanentlyRemoved(state, cond.isCompanion) && (runtime?.isCompanion ?? false) === (cond.equals ?? true);
  }
  if ('questStatus' in cond) {
    return state.quests?.[cond.questStatus.questId]?.status === cond.questStatus.equals;
  }
  if ('cooldownReady' in cond) {
    const last = Number(state.flags[cond.cooldownReady.key] ?? state.player.flags[cond.cooldownReady.key] ?? -1000000);
    return state.time - last >= cond.cooldownReady.minutes;
  }
  if ('regionExploration' in cond) {
    return compare(state.regionIntel?.[cond.regionExploration.regionId]?.exploration ?? 0, cond.regionExploration.op, cond.regionExploration.value);
  }
  if ('knowsSpell' in cond) {
    return knowsSpell(state, cond.knowsSpell);
  }
  if ('tidePhase' in cond) {
    return getTideInfo(state.time).phase === cond.tidePhase;
  }
  if ('dayLimitReady' in cond) {
    const day = Math.floor(state.time / 1440) + 1;
    const last = Number(state.player.flags[cond.dayLimitReady] ?? state.flags[cond.dayLimitReady] ?? 0);
    return last !== day;
  }
  if ('hasFlag' in cond) {
    return compare(state.player.flags[cond.hasFlag] ?? false, 'eq', cond.equals ?? true);
  }
  if ('phase' in cond) return state.phase === cond.phase;
  if ('event' in cond) {
    if (!event) return false;
    const actual = getByPath(event.payload, cond.event.path);
    return compare(actual, cond.event.op, cond.event.value);
  }
  return false;
}

/**
 * 生成条件不满足时的可读原因（用于禁用态“需要：xxx”提示）。
 */
export function explainCondition(
  cond: Condition,
  state: GameState,
  reg: ContentRegistry,
): string | null {
  if ('all' in cond) {
    for (const sub of cond.all) {
      const r = explainCondition(sub, state, reg);
      if (r) return r;
    }
    return null;
  }
  if ('any' in cond) {
    const reasons = cond.any.map((c) => explainCondition(c, state, reg)).filter(Boolean);
    return evaluateCondition(cond, { state, reg }) ? null : reasons.join(' 或 ') || null;
  }
  if ('not' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  if ('stat' in cond) {
    const cur = state.stats[cond.stat] ?? 0;
    const ok = compare(cur, cond.op, cond.value);
    if (ok) return null;
    const name = reg.stats.has(cond.stat) ? reg.t(reg.stats.get(cond.stat).nameKey) : cond.stat;
    const symbol: Record<string, string> = { eq: '=', neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤' };
    return `${name} ${symbol[cond.op]} ${cond.value}`;
  }
  if ('hasTag' in cond) {
    if (state.tags.includes(cond.hasTag)) return null;
    const name = reg.tags.has(cond.hasTag) ? reg.t(reg.tags.get(cond.hasTag).nameKey) : cond.hasTag;
    return reg.t('ui.reason.need_tag', { name });
  }
  if ('hasItem' in cond) {
    const need = cond.count ?? 1;
    if (getAccessibleItemCount(state, cond.hasItem) >= need) return null;
    const name = reg.items.has(cond.hasItem) ? reg.t(reg.items.get(cond.hasItem).nameKey) : cond.hasItem;
    return reg.t('ui.reason.need_item', { name });
  }
  if ('flag' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  if ('npcAffection' in cond || 'npcAttitude' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('tidePhase' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t(`explore.tide.${cond.tidePhase}`);
  }
  if ('dayLimitReady' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('npcRomanceable' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('canBeginPartnership' in cond) {
    if (evaluateCondition(cond, { state, reg })) return null;
    if (state.partnerships?.betrayed.includes(cond.canBeginPartnership)) return reg.t('romance.reason.betrayed');
    if ((state.partnerships?.cooldownUntil ?? 0) > state.time) return reg.t('romance.reason.cooldown');
    return reg.t('romance.reason.exclusive');
  }
  if ('academicSession' in cond) return academicSessionReason(state, reg, cond.academicSession.courseId, cond.academicSession.mode);
  if ('festivalActivity' in cond) return festivalActivityReason(state, reg, cond.festivalActivity);
  if ('regionalEncounter' in cond) {
    if (evaluateCondition(cond, { state, reg })) return null;
    const option = encounterById(cond.regionalEncounter.id)?.options.find(o => o.id === cond.regionalEncounter.optionId);
    for (const cost of option?.costs ?? []) {
      if (cost.type === 'removeItem' && getAccessibleItemCount(state, cost.itemId) < (cost.count ?? 1)) {
        return reg.t('ai_encounters.need_item', { name: reg.t(reg.items.get(cost.itemId).nameKey), count: cost.count ?? 1 });
      }
    }
    return reg.t('ui.reason.unmet');
  }
  if ('festivalToday' in cond || 'npcMet' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  if ('partner' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  if ('npcStatus' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('npcAtLocation' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('npcRemoved' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('hasEquipped' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('timedObjective' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('isCompanion' in cond || 'knowsSpell' in cond || 'regionExploration' in cond || 'cooldownReady' in cond || 'questStatus' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('hasFlag' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('phase' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.phase_mismatch');
  return null;
}
