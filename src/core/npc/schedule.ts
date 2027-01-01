import type { ContentRegistry } from '../Registry';
import type { GameState } from '../types';
import { evaluateCondition } from '../ConditionEvaluator';
import type { NpcDefinition, NpcScheduleSlot } from './types';

export interface NpcResolvedSchedule {
  locationId: string;
  activity: string | null;
  ruleId: string | null;
}

export const DEFAULT_WAKE_MINUTES = 7 * 60;

/** 解析 24 小时制 'HH:mm' 为当日分钟偏移（0..1439） */
export function parseClockMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 0;
  const hh = Math.max(0, Math.min(23, Number(m[1])));
  const mm = Math.max(0, Math.min(59, Number(m[2])));
  return hh * 60 + mm;
}

/** 将累计时间分钟数换算为当日分钟偏移（0..1439） */
export function getTimeOfDayMinutes(totalMinutes: number): number {
  return ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
}

/** 判断当日分钟偏移是否落在 [start, end) 区间内（支持跨午夜） */
export function isMinutesInRange(tod: number, start: number, end: number): boolean {
  if (start === end) return true;
  if (start < end) return tod >= start && tod < end;
  return tod >= start || tod < end;
}

/** 获取 NPC 起床时间的当日分钟偏移（缺省 07:00） */
export function getNpcWakeMinutes(def: NpcDefinition | undefined, fallback = DEFAULT_WAKE_MINUTES): number {
  if (!def?.schedule?.wakeTime) return fallback;
  return parseClockMinutes(def.schedule.wakeTime);
}

/** 判断 NPC 当前是否处于睡眠时段 */
export function isNpcSleeping(def: NpcDefinition | undefined, totalMinutes: number): boolean {
  const sched = def?.schedule;
  if (!sched) return false;
  const tod = getTimeOfDayMinutes(totalMinutes);
  const start = parseClockMinutes(sched.sleepTime);
  const end = parseClockMinutes(sched.wakeTime);
  return isMinutesInRange(tod, start, end);
}

function findMatchingSlot(slots: readonly NpcScheduleSlot[] | undefined, tod: number): NpcScheduleSlot | null {
  if (!slots?.length) return null;
  for (const slot of slots) {
    if (isMinutesInRange(tod, parseClockMinutes(slot.start), parseClockMinutes(slot.end))) {
      return slot;
    }
  }
  return null;
}

/** 获取 NPC 按常规活动时间表在指定时间所在的区域 id（忽略条件优先级） */
export function getNpcScheduledLocation(def: NpcDefinition | undefined, totalMinutes: number): string | null {
  return findMatchingSlot(def?.schedule?.slots, getTimeOfDayMinutes(totalMinutes))?.locationId ?? null;
}

/** 获取 NPC 按常规活动时间表在指定时间的简短活动说明（忽略条件优先级） */
export function getNpcScheduledActivity(def: NpcDefinition | undefined, totalMinutes: number): string | null {
  return findMatchingSlot(def?.schedule?.slots, getTimeOfDayMinutes(totalMinutes))?.activity ?? null;
}

/**
 * 解析 NPC 当前实际所在区域与行为（轻量优先级意图）：
 * 1. 同行跟随玩家；
 * 2. schedule.priorities 中首个满足 when 条件且命中当前时段的规则；
 * 3. schedule.slots 常规兜底时段。
 */
export function resolveNpcSchedule(
  state: GameState,
  reg: ContentRegistry | undefined,
  npcId: string,
): NpcResolvedSchedule | null {
  const runtime = state.npcs[npcId];
  if (runtime?.permanentlyRemoved || state.player.flags[`${npcId}_permanently_removed`] === true
    || runtime?.status === 'dead' || runtime?.status === 'missing' || runtime?.status === 'estranged') return null;
  if (state.npcs[npcId]?.isCompanion === true) {
    return { locationId: state.locationId, activity: '同行跟随', ruleId: 'companion' };
  }
  const def = reg?.npcs.tryGet(npcId);
  const sched = def?.schedule;
  if (!sched) return null;

  const tod = getTimeOfDayMinutes(state.time);
  if (sched.priorities?.length) {
    for (const rule of sched.priorities) {
      if (!rule.when || evaluateCondition(rule.when, { state, reg })) {
        const slot = findMatchingSlot(rule.slots, tod);
        if (slot) {
          return {
            locationId: slot.locationId,
            activity: slot.activity ?? null,
            ruleId: rule.id ?? null,
          };
        }
      }
    }
  }

  const fallback = findMatchingSlot(sched.slots, tod);
  if (!fallback) return null;
  return {
    locationId: fallback.locationId,
    activity: fallback.activity ?? null,
    ruleId: null,
  };
}

/** 获取 NPC 当前实际所在区域 id（同行优先跟随玩家，其次命中优先级条件日程） */
export function getNpcLocation(state: GameState, reg: ContentRegistry | undefined, npcId: string): string | null {
  return resolveNpcSchedule(state, reg, npcId)?.locationId ?? null;
}

/** 获取 NPC 当前实际活动说明 */
export function getNpcActivity(state: GameState, reg: ContentRegistry | undefined, npcId: string): string | null {
  return resolveNpcSchedule(state, reg, npcId)?.activity ?? null;
}

/** 礼盒次日清晨剧情：强制玩家在诺亚起床后延后该分钟数醒来（06:30 + 15 = 06:45） */
export const DRESS_MORNING_WAKE_OFFSET_MINUTES = 15;

/** 若命中次日清晨礼盒剧情待触发条件，返回强制起床时间（诺亚起床时间后 15 分钟），否则返回 null */
export function getForcedDressMorningWakeMinutes(
  state: GameState,
  reg: ContentRegistry,
  nextDay: number,
): number | null {
  if (state.noahDressGiftedDay === undefined) return null;
  if (state.player.flags.noah_homeward === true && state.player.flags.noah_rejoined !== true) return null;
  if (state.player.flags.noah_dress_morning_done === true) return null;
  if (nextDay <= state.noahDressGiftedDay) return null;
  const noah = state.npcs.noah;
  if (!noah || noah.status !== 'normal') return null;
  if (noah.permanentlyRemoved === true || state.player.flags.noah_permanently_removed === true) return null;
  return (getNpcWakeMinutes(reg.npcs.tryGet('noah')) + DRESS_MORNING_WAKE_OFFSET_MINUTES) % 1440;
}
