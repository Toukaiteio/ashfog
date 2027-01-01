import type { Condition, Effect, EventChoice } from '../../core/types';
import { LORE_FRAGMENT_SETS } from '../../core/systems/config';

type Items = Record<string, number>;

interface ActionOptions {
  contactCorruption?: number;
  items?: Items;
  spend?: Items;
  stats?: Partial<Record<'hp' | 'aether' | 'corruption' | 'hunger' | 'thirst', number>>;
  condition?: Condition;
  once?: string;
  daily?: boolean;
  flags?: string[];
  showWhenLocked?: boolean;
  labelKey?: string;
  logKey?: string;
  extra?: Effect[];
  risk?: EventChoice['risk'];
}

export const has = (hasFlag: string): Condition => ({ hasFlag });
export const missing = (flag: string): Condition => ({ not: has(flag) });

/** 材料校验和扣除共用同一份清单；普通采集只结算，不重复追加正文。 */
export function action(id: string, minutes: number, options: ActionOptions = {}): EventChoice {
  const { condition, once, daily, flags = [], spend = {}, items = {}, stats = {} } = options;
  const checks: Condition[] = [];
  const effects: Effect[] = [];
  if (once) checks.push(missing(once));
  if (condition) checks.push(condition);
  if (daily) {
    const key = `site_${id}_day`;
    checks.push({ dayLimitReady: key });
    effects.push({ type: 'setFlag', key, value: '__day__' });
  }
  for (const [itemId, count] of Object.entries(spend)) {
    checks.push({ hasItem: itemId, count });
    effects.push({ type: 'removeItem', itemId, count });
  }
  effects.push({ type: 'advanceTime', minutes });
  for (const [target, delta] of Object.entries(stats)) effects.push({ type: 'modifyStat', target, delta });
  if (options.contactCorruption) effects.push({ type: 'modifyStat', target: 'corruption', delta: options.contactCorruption });
  for (const [itemId, count] of Object.entries(items)) effects.push({ type: 'addItem', itemId, count });
  if (once) effects.push({ type: 'setFlag', key: once, value: true });
  for (const key of flags) effects.push({ type: 'setFlag', key, value: true });
  if (options.extra) effects.push(...options.extra);
  if (once || options.logKey) {
    effects.push({ type: 'emitLog', style: 'narrative', key: options.logKey ?? `ai_sites.log.${id}` });
  }
  return {
    id,
    labelKey: options.labelKey ?? `sites.action.${id}`,
    echoLog: false,
    condition: checks.length > 1 ? { all: checks } : checks[0],
    showWhenLocked: options.showWhenLocked,
    risk: options.risk,
    effects,
  };
}

/** 旧选项的 id、标签和一次性事件原文保持不变。 */
export function regionAction(id: string, minutes: number, options: ActionOptions = {}): EventChoice {
  const base = `explore.node.region_ops.${id}`;
  return action(id, minutes, {
    labelKey: base,
    logKey: options.once ? `${base}_log` : undefined,
    ...options,
  });
}

export function repair(id: string, minutes: number, flag: string, spend: Items): EventChoice {
  return action(id, minutes, { once: flag, spend, showWhenLocked: true });
}

export function regionRepair(id: string, minutes: number, flag: string, spend: Items): EventChoice {
  return regionAction(id, minutes, { once: flag, spend, showWhenLocked: true });
}

export function dogEncounter(id: string, until: string, labelKey?: string): EventChoice {
  return action(id, 5, {
    labelKey, condition: missing(until), risk: 'danger',
    extra: [{ type: 'startCombat', enemyId: 'feral_dog' }],
  });
}

/** 兼容旧存档已拼好的线索组，也可以直接由定点调查收齐。 */
export function discovery(id: string, items: Items): EventChoice {
  const set = LORE_FRAGMENT_SETS.find((entry) => entry.discoveryId === id);
  if (!set) throw new Error(`Unknown campus discovery: ${id}`);
  return action(id, 10, {
    condition: { any: [has(`lore_${set.setId}_ready`), { all: set.fragmentIds.map(has) }] },
    once: `${id}_done`, items,
  });
}
