import type { ContentRegistry } from './Registry';
import { isNpcPermanentlyRemoved } from './npc/state';
import type { GameState } from './types';

export const EXTRA_CONSUMPTION_BUFF_ID = 'extra_consumption';
export const MAGIC_SUPPORT_BUFF_ID = 'magic_support';
export const MAID_NOAH_BUFF_ID = 'maid_noah';

/** 队伍编辑界面固定展示的候选角色顺序 */
export const PARTY_CANDIDATE_IDS = ['noah', 'lina', 'ailin'] as const;

/** 艾琳在「寻找艾琳」事件中以昏迷状态临时挂入队伍待带回的标记 */
export const AILIN_TEMP_IN_PARTY_FLAG = 'ailin_temp_in_party';

/** 判断诺亚当前是否处于穿着女仆装状态（已触发次日清晨彩蛋且当日标记为穿着） */
export function isNoahWearingMaidOutfit(state: GameState): boolean {
  return (
    state.player.flags.noah_dress_morning_done === true &&
    state.player.flags.noah_maid_outfit_today === true
  );
}

/** 判定艾琳是否处于「提前完成寻找艾琳后以昏迷状态临时挂入队伍待带回」 */
export function isAilinTempComaInParty(state: GameState): boolean {
  if (isNpcPermanentlyRemoved(state, 'ailin')) return false;
  const ailin = state.npcs.ailin;
  if (!ailin || ailin.status !== 'coma') return false;
  return state.player.flags[AILIN_TEMP_IN_PARTY_FLAG] === true || ailin.isCompanion === true;
}

/** 获取当前实际在探索队伍中的 NPC id 列表（去重，剔除已离场/失踪/死亡角色） */
export function getActivePartyIds(state: GameState): string[] {
  const result: string[] = [];
  const add = (id: string) => {
    if (result.includes(id)) return;
    if (isNpcPermanentlyRemoved(state, id)) return;
    const rt = state.npcs[id];
    if (!rt || rt.status === 'missing' || rt.status === 'dead' || rt.status === 'estranged') return;
    result.push(id);
  };

  for (const id of state.partyMembers ?? []) {
    add(id);
  }
  // 兼容旧存档：诺亚若通过剧情设为同行且处于清醒状态，也视为在队
  if (state.npcs.noah?.isCompanion === true && state.npcs.noah.status === 'normal' && !result.includes('noah')) {
    add('noah');
  }
  // 艾琳若处于昏迷临时待带回状态，强制挂入队伍
  if (isAilinTempComaInParty(state)) {
    add('ailin');
  }
  return result;
}

/** 统计当前探索队伍中的昏迷成员人数（每 1 名叠加 1 层「额外消耗」） */
export function getComaPartyCount(state: GameState): number {
  let count = 0;
  for (const id of getActivePartyIds(state)) {
    if (state.npcs[id]?.status === 'coma') count += 1;
  }
  return count;
}

/** 统计当前探索队伍中的清醒/可行动成员人数 */
export function getAwakePartyCount(state: GameState): number {
  let count = 0;
  for (const id of getActivePartyIds(state)) {
    const st = state.npcs[id]?.status;
    if (st === 'normal' || st === 'injured') count += 1;
  }
  return count;
}

/** 诺亚是否以清醒状态处于当前探索队伍中（触发「魔法支援」） */
export function isNoahActiveInParty(state: GameState): boolean {
  if (!getActivePartyIds(state).includes('noah')) return false;
  const rt = state.npcs.noah;
  return Boolean(rt && (rt.status === 'normal' || rt.status === 'injured') && !isNpcPermanentlyRemoved(state, 'noah'));
}

/** 是否生效「魔法支援」（上限 1 层） */
export function hasMagicSupportBuff(state: GameState): boolean {
  return isNoahActiveInParty(state);
}

/** 是否生效「女仆诺亚」（上限 1 层；与「魔法支援」同时生效、互不覆盖） */
export function hasMaidNoahBuff(state: GameState): boolean {
  return isNoahActiveInParty(state) && isNoahWearingMaidOutfit(state);
}

/**
 * 「额外消耗」叠加数值（第 1 层起生效）：
 * - 污染增长：+50% / 层
 * - 食物、水分、营养消耗：第 1 层 +10%，每多 1 层 +2%
 * - 污染影响效果：+40% / 层
 */
export function getExtraConsumptionModifiers(comaStacks: number): {
  corruptionGrowthDelta: number;
  survivalCostDelta: number;
  corruptionImpactDelta: number;
} {
  if (comaStacks <= 0) {
    return { corruptionGrowthDelta: 0, survivalCostDelta: 0, corruptionImpactDelta: 0 };
  }
  return {
    corruptionGrowthDelta: 0.5 * comaStacks,
    survivalCostDelta: 0.1 + 0.02 * (comaStacks - 1),
    corruptionImpactDelta: 0.4 * comaStacks,
  };
}

/** 队伍对污染增长倍率的增量 */
export function getPartyCorruptionGrowthDelta(state: GameState): number {
  return getExtraConsumptionModifiers(getComaPartyCount(state)).corruptionGrowthDelta;
}

/** 队伍对污染负面影响倍率的增量 */
export function getPartyCorruptionImpactDelta(state: GameState): number {
  return getExtraConsumptionModifiers(getComaPartyCount(state)).corruptionImpactDelta;
}

/** 队伍对食物、水分、营养消耗的综合倍率（昏迷额外消耗 + 女仆诺亚 -25%） */
export function getPartySurvivalCostMultiplier(state: GameState): number {
  const extra = getExtraConsumptionModifiers(getComaPartyCount(state)).survivalCostDelta;
  const maid = hasMaidNoahBuff(state) ? -0.25 : 0;
  return Math.max(0, 1 + extra + maid);
}

/** 队伍对魔力消耗的综合倍率（魔法支援 -25% + 女仆诺亚 -15%） */
export function getPartyManaCostMultiplier(state: GameState): number {
  const support = hasMagicSupportBuff(state) ? -0.25 : 0;
  const maid = hasMaidNoahBuff(state) ? -0.15 : 0;
  return Math.max(0, 1 + support + maid);
}

export interface PartyCandidateInfo {
  npcId: string;
  name: string;
  status: 'normal' | 'injured' | 'coma' | 'missing' | 'dead' | 'estranged';
  inParty: boolean;
  /** 是否允许玩家主动编入/移出 */
  canToggle: boolean;
  /** 不可主动移出（例如艾琳昏迷临时挂入队伍待带回） */
  lockedInParty: boolean;
  /** 当前状态简短说明 */
  statusText: string;
  /** 无法入队原因（若有） */
  lockReason?: string;
  /** 增益/减益简短标签 */
  effectTags: string[];
}

/** 获取队伍编辑界面展示的候选角色信息 */
export function getPartyCandidateInfo(
  state: GameState,
  reg: ContentRegistry,
  npcId: string,
): PartyCandidateInfo | null {
  const def = reg.npcs.tryGet(npcId);
  const rt = state.npcs[npcId];
  if (!def || !rt) return null;

  const activeIds = getActivePartyIds(state);
  const inParty = activeIds.includes(npcId);
  const removed = isNpcPermanentlyRemoved(state, npcId);

  if (npcId === 'noah') {
    const awake = !removed && (rt.status === 'normal' || rt.status === 'injured');
    const wearingMaid = awake && isNoahWearingMaidOutfit(state);
    const effectTags: string[] = [];
    if (awake) {
      effectTags.push('魔法支援');
      if (wearingMaid) effectTags.push('女仆诺亚');
    } else if (rt.status === 'coma') {
      effectTags.push('昏迷 · 无增益');
    }
    return {
      npcId,
      name: def.name,
      status: rt.status,
      inParty: awake && inParty,
      canToggle: awake,
      lockedInParty: false,
      statusText: removed ? '已离场' : rt.status === 'coma' ? '昏迷' : rt.status === 'missing' ? '失踪' : wearingMaid ? '苏醒 · 女仆装' : '苏醒',
      lockReason: awake ? undefined : rt.status === 'coma' ? '诺亚处于昏迷状态，无法主动编入队伍' : '当前状态无法编入队伍',
      effectTags,
    };
  }

  if (npcId === 'lina') {
    return {
      npcId,
      name: def.name,
      status: rt.status,
      inParty: false,
      canToggle: false,
      lockedInParty: false,
      statusText: removed ? '已离场' : rt.status === 'coma' ? '昏迷' : rt.status === 'missing' ? '失踪' : '不可入队',
      lockReason: '当前剧情阶段暂不可入队',
      effectTags: [],
    };
  }

  if (npcId === 'ailin') {
    const tempComa = isAilinTempComaInParty(state);
    if (tempComa) {
      return {
        npcId,
        name: def.name,
        status: 'coma',
        inParty: true,
        canToggle: false,
        lockedInParty: true,
        statusText: '昏迷 · 临时同行',
        lockReason: '等待带回宿舍，期间不可移出',
        effectTags: ['额外消耗 +1'],
      };
    }
    return {
      npcId,
      name: def.name,
      status: rt.status,
      inParty: false,
      canToggle: false,
      lockedInParty: false,
      statusText: removed ? '已离场' : rt.status === 'coma' ? '昏迷' : rt.status === 'missing' ? '失踪' : '不可入队',
      lockReason: '当前剧情阶段暂不可入队',
      effectTags: [],
    };
  }

  return null;
}

/**
 * 新的一轮探索开始时触发诺亚相关队伍增益效果：
 * - 魔法支援：4 项独立 25% 概率判定（可同时触发）
 * - 女仆诺亚：必触发（魔力 +5、污染 -2）
 */
export function applyExploreRoundStartBuffs(
  state: GameState,
  rng: { next(): number },
  dispatch: (effects: readonly import('./types').Effect[]) => void,
): void {
  const effects: import('./types').Effect[] = [];
  if (hasMagicSupportBuff(state)) {
    if (rng.next() < 0.25) {
      effects.push({ type: 'modifyStat', target: 'hunger', delta: 5 });
      effects.push({ type: 'modifyStat', target: 'nutrition', delta: 5 });
    }
    if (rng.next() < 0.25) {
      effects.push({ type: 'modifyStat', target: 'thirst', delta: 5 });
      effects.push({ type: 'modifyStat', target: 'nutrition', delta: 5 });
    }
    if (rng.next() < 0.25) {
      effects.push({ type: 'modifyStat', target: 'aether', delta: 5 });
    }
    if (rng.next() < 0.25) {
      effects.push({ type: 'modifyStat', target: 'corruption', delta: -2 });
    }
  }
  if (hasMaidNoahBuff(state)) {
    effects.push({ type: 'modifyStat', target: 'aether', delta: 5 });
    effects.push({ type: 'modifyStat', target: 'corruption', delta: -2 });
  }
  if (effects.length > 0) dispatch(effects);
}
