import type { Condition, EventPayloadMap, EventType, GameState } from './types';
import type { ContentRegistry } from './Registry';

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
    return evaluateCondition(cond, { state }) ? null : reasons.join(' 或 ') || null;
  }
  if ('not' in cond) return evaluateCondition(cond, { state }) ? null : reg.t('reason.unmet');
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
    return reg.t('reason.need_tag', { name });
  }
  if ('hasItem' in cond) {
    const need = cond.count ?? 1;
    if ((state.inventory[cond.hasItem] ?? 0) >= need) return null;
    const name = reg.items.has(cond.hasItem) ? reg.t(reg.items.get(cond.hasItem).nameKey) : cond.hasItem;
    return reg.t('reason.need_item', { name });
  }
  if ('flag' in cond) return evaluateCondition(cond, { state }) ? null : reg.t('reason.unmet');
  if ('phase' in cond) return evaluateCondition(cond, { state }) ? null : reg.t('reason.phase_mismatch');
  return null;
}
