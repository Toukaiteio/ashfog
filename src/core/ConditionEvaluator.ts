import type { Condition, EventPayloadMap, EventType, GameState } from './types';
import type { ContentRegistry } from './Registry';
import { createNpcRuntimeState, isNpcPermanentlyRemoved } from './npc/state';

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
  if ('all' in cond) return cond.all.every((c) => evaluateCondition(c, ctx));
  if ('any' in cond) return cond.any.some((c) => evaluateCondition(c, ctx));
  if ('not' in cond) return !evaluateCondition(cond.not, ctx);
  if ('stat' in cond) return compare(state.stats[cond.stat] ?? 0, cond.op, cond.value);
  if ('hasTag' in cond) return state.tags.includes(cond.hasTag);
  if ('hasItem' in cond) return (state.inventory[cond.hasItem] ?? 0) >= (cond.count ?? 1);
  if ('flag' in cond) return compare(state.flags[cond.flag] ?? false, 'eq', cond.equals);
  if ('npcAffection' in cond) {
    const def = ctx.reg?.npcs.tryGet(cond.npcAffection);
    const runtime = state.npcs[cond.npcAffection] ?? (def ? createNpcRuntimeState(def) : undefined);
    return runtime ? compare(runtime.affection, cond.op, cond.value) : false;
  }
  if ('npcRomanceable' in cond) {
    const def = ctx.reg?.npcs.tryGet(cond.npcRomanceable);
    return (def?.romanceable ?? false) === (cond.equals ?? true);
  }
  if ('npcStatus' in cond) {
    const def = ctx.reg?.npcs.tryGet(cond.npcStatus);
    const runtime = state.npcs[cond.npcStatus] ?? (def ? createNpcRuntimeState(def) : undefined);
    return runtime ? runtime.status === cond.equals : false;
  }
  if ('npcRemoved' in cond) {
    return isNpcPermanentlyRemoved(state, cond.npcRemoved) === (cond.equals ?? true);
  }
  if ('isCompanion' in cond) {
    const runtime = state.npcs[cond.isCompanion];
    return !isNpcPermanentlyRemoved(state, cond.isCompanion) && (runtime?.isCompanion ?? false) === (cond.equals ?? true);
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
    if ((state.inventory[cond.hasItem] ?? 0) >= need) return null;
    const name = reg.items.has(cond.hasItem) ? reg.t(reg.items.get(cond.hasItem).nameKey) : cond.hasItem;
    return reg.t('ui.reason.need_item', { name });
  }
  if ('flag' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  if ('npcAffection' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('npcRomanceable' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('npcStatus' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('npcRemoved' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('isCompanion' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('hasFlag' in cond) {
    return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.unmet');
  }
  if ('phase' in cond) return evaluateCondition(cond, { state, reg }) ? null : reg.t('ui.reason.phase_mismatch');
  return null;
}
