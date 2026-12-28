import type { ContentRegistry } from './Registry';
import { evaluateCondition } from './ConditionEvaluator';
import { isNpcPermanentlyRemoved } from './npc/state';
import { getNpcLocation } from './npc/schedule';
import type { GameState, GiftConfig, GiftRejectionRule, ItemDef } from './types';

/** 了解莉娜与艾琳主仆关系的全局标记（置为 true 后解锁艾琳对应拒绝回复） */
export const KNOWN_LINA_AILIN_MASTER_SERVANT_FLAG = 'known_lina_ailin_master_servant';

const DEFAULT_GIFT_CONFIG: GiftConfig = {
  enumerableTargets: ['noah'],
  validTargets: ['noah'],
};

/** 判定物品是否为可赠送礼物 */
export function isGiftableItem(item: ItemDef | undefined): boolean {
  if (!item) return false;
  return (
    (item.tags ?? []).includes('giftable') ||
    item.category === 'gift' ||
    Boolean(item.giftConfig)
  );
}

/** 获取物品的礼物配置；未显式配置时回退为默认仅面向诺亚 */
export function getGiftConfig(item: ItemDef): GiftConfig {
  return item.giftConfig ?? DEFAULT_GIFT_CONFIG;
}

/** 判定 NPC 当前是否与玩家处于同一区域（结合 NPC 作息与活动时间表） */
export function isNpcInSameArea(state: GameState, reg: ContentRegistry, npcId: string): boolean {
  const runtime = state.npcs[npcId];
  if (runtime?.isCompanion === true) return true;

  const loc = state.locationId;
  const scheduled = getNpcLocation(state, reg, npcId);
  if (scheduled && scheduled === loc) {
    if (npcId === 'noah') return true;
    if (npcId === 'lina' || npcId === 'horl' || npcId === 'vera') {
      return runtime?.met === true || state.player.flags[`${npcId}_known`] === true;
    }
    if (npcId === 'ailin') {
      return runtime?.met === true;
    }
    return true;
  }

  // 未配置作息或兼容宿舍大厅交互时回退到既有位置判定
  if (!scheduled) {
    if (loc === 'dorm_hub') return npcId === 'noah';
    if (loc === 'dorm_hall') {
      if (npcId === 'noah') return true;
      if (npcId === 'lina' || npcId === 'horl' || npcId === 'vera') {
        return runtime?.met === true || state.player.flags[`${npcId}_known`] === true;
      }
      if (npcId === 'ailin') return runtime?.met === true;
    }
  }
  return false;
}

/** 判定 NPC 当前状态与位置是否允许出现在可赠送列表中 */
export function isNpcGiftEligible(state: GameState, reg: ContentRegistry, npcId: string): boolean {
  if (!reg.npcs.tryGet(npcId)) return false;
  if (isNpcPermanentlyRemoved(state, npcId)) return false;
  const runtime = state.npcs[npcId];
  if (!runtime) return false;
  // 昏迷、失踪、死亡、决裂角色均不可作为赠送对象
  if (
    runtime.status === 'coma' ||
    runtime.status === 'missing' ||
    runtime.status === 'dead' ||
    runtime.status === 'estranged'
  ) {
    return false;
  }
  return isNpcInSameArea(state, reg, npcId);
}

export interface GiftTargetEntry {
  npcId: string;
  name: string;
  isValidTarget: boolean;
  conditionMet: boolean;
}

/** 获取某件礼物在当前场景下可枚举出的赠送目标列表 */
export function getEnumerableGiftTargets(
  state: GameState,
  reg: ContentRegistry,
  item: ItemDef,
): GiftTargetEntry[] {
  const cfg = getGiftConfig(item);
  const conditionMet = cfg.condition ? evaluateCondition(cfg.condition, { state, reg }) : true;
  const seen = new Set<string>();
  const result: GiftTargetEntry[] = [];

  for (const npcId of cfg.enumerableTargets) {
    if (seen.has(npcId)) continue;
    seen.add(npcId);
    if (!isNpcGiftEligible(state, reg, npcId)) continue;
    const def = reg.npcs.tryGet(npcId);
    const isValidTarget = cfg.validTargets.includes(npcId);
    result.push({
      npcId,
      name: def?.name ?? npcId,
      isValidTarget,
      conditionMet: isValidTarget ? conditionMet : true,
    });
  }
  return result;
}

function resolveRuleKeys(rule: GiftRejectionRule): string[] {
  if (rule.logKeys && rule.logKeys.length > 0) return rule.logKeys;
  if (rule.logKey) return [rule.logKey];
  return [];
}

export type GiftResolution =
  | { kind: 'invalid' }
  | { kind: 'reject'; npcId: string; logKeys: string[] }
  | { kind: 'condition_failed'; npcId: string; logKeys: string[] }
  | { kind: 'accept'; npcId: string };

/** 纯函数解析一次赠送尝试的结果 */
export function resolveGiftAction(
  state: GameState,
  reg: ContentRegistry,
  itemId: string,
  targetNpcId?: string,
): GiftResolution {
  const item = reg.items.tryGet(itemId);
  if (!isGiftableItem(item) || !item) return { kind: 'invalid' };
  if ((state.inventory[itemId] ?? 0) <= 0) return { kind: 'invalid' };

  const cfg = getGiftConfig(item);
  const resolvedTarget = targetNpcId ?? 'noah';

  if (!cfg.enumerableTargets.includes(resolvedTarget)) return { kind: 'invalid' };
  if (!isNpcGiftEligible(state, reg, resolvedTarget)) return { kind: 'invalid' };

  // 可枚举但非可赠送对象：匹配专属拒绝回复，不消耗道具
  if (!cfg.validTargets.includes(resolvedTarget)) {
    const rules = cfg.rejectReplies?.[resolvedTarget] ?? [];
    for (const rule of rules) {
      if (!rule.condition || evaluateCondition(rule.condition, { state, reg })) {
        const logKeys = resolveRuleKeys(rule);
        if (logKeys.length > 0) return { kind: 'reject', npcId: resolvedTarget, logKeys };
      }
    }
    return { kind: 'invalid' };
  }

  // 可赠送对象：校验赠送条件（如好感度阈值）
  if (cfg.condition && !evaluateCondition(cfg.condition, { state, reg })) {
    const rules = cfg.conditionFailRules ?? [];
    for (const rule of rules) {
      if (!rule.condition || evaluateCondition(rule.condition, { state, reg })) {
        const logKeys = resolveRuleKeys(rule);
        if (logKeys.length > 0) return { kind: 'condition_failed', npcId: resolvedTarget, logKeys };
      }
    }
    return {
      kind: 'condition_failed',
      npcId: resolvedTarget,
      logKeys: cfg.conditionFailLogKey ? [cfg.conditionFailLogKey] : [],
    };
  }

  return { kind: 'accept', npcId: resolvedTarget };
}
