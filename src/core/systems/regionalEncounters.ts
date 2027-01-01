import { REGIONAL_ENCOUNTERS } from '../../content/encounters/definitions';
import { evaluateCondition } from '../ConditionEvaluator';
import { getWeather } from '../climate';
import { getAccessibleItemCount } from '../itemRouting';
import { getNpcLocation, getTimeOfDayMinutes, isNpcSleeping } from '../npc/schedule';
import { isNpcPermanentlyRemoved } from '../npc/state';
import type { ContentRegistry } from '../Registry';
import { RNG } from '../RNG';
import type { EventNode, GameState } from '../types';
import type { Effect } from '../types';
import type { EffectRuntime } from '../EffectDispatcher';
import { festivalFreeTime } from './festivals';
import { awardExperience } from './progression';
import type { RegionalEncounterDef, RegionalEncounterOption, RegionalEncounterRequest, RegionalEncounterState } from './regionalEncounterTypes';

export const ENCOUNTER_RULES = { chance: 0.4, checkMinutes: 60, dailyLimit: 2, offerMinutes: 180 } as const;
export const encounterKey = (id: string, field: string) => `ai_encounters.${id}.${field}`;
export const encounterChoicePrefix = (id: string) => `encounter_${id}_`;
export const encounterById = (id: string) => REGIONAL_ENCOUNTERS.find(e => e.id === id);

export function regionalEncounterFreeTime(s: GameState, reg: ContentRegistry): boolean {
  if (!festivalFreeTime(s, reg) || (s.pendingLoot?.length ?? 0) > 0) return false;
  if (s.quests.side_find_noah?.status === 'active' || s.timedObjectives?.find_ailin?.status === 'active') return false;
  return !s.regionalEncounters?.active || s.regionalEncounters.active.stage === 'offered';
}

/** 只约束尚未接受的小事；开始阅读后不会因天气、时刻改变而半途撤回选择。 */
export function encounterEligible(s: GameState, reg: ContentRegistry, def: RegionalEncounterDef): boolean {
  if (!def.nodes.includes(s.locationId)) return false;
  if ((def.area === 'dorm' || def.area === 'campus') && !s.player.flags.horl_known) return false;
  if ((def.area === 'dorm') && !s.player.flags.campus_restored && s.dormLampFuelHours < 1) return false;
  const hour = getTimeOfDayMinutes(s.time) / 60;
  if (hour < def.hours[0] || hour >= def.hours[1]) return false;
  if (def.condition && !evaluateCondition(def.condition, { state: s, reg })) return false;
  if (def.weather && !def.weather.includes(getWeather(s.climate.seed, s.time))) return false;
  if (def.npcId) {
    const npc = s.npcs[def.npcId];
    if (!npc?.met || npc.status !== 'normal' || isNpcPermanentlyRemoved(s, def.npcId)
      || isNpcSleeping(reg.npcs.tryGet(def.npcId), s.time)
      || getNpcLocation(s, reg, def.npcId) !== s.locationId || (def.companion && !npc.isCompanion)) return false;
  }
  if (def.follows) {
    const previous = s.regionalEncounters?.records[def.follows.id];
    if (previous?.optionId !== def.follows.optionId || previous.completedAt === undefined
      || s.time - previous.completedAt < def.follows.minutes) return false;
  }
  return true;
}

export function encounterOptionReady(s: GameState, reg: ContentRegistry, option: RegionalEncounterOption): boolean {
  if (option.condition && !evaluateCondition(option.condition, { state: s, reg })) return false;
  return (option.costs ?? []).every(e => {
    if (e.type === 'removeItem') return getAccessibleItemCount(s, e.itemId) >= (e.count ?? 1);
    if (e.type === 'modifyStat' && (e.delta ?? 0) < 0) return (s.stats[e.target] ?? 0) >= -(e.delta ?? 0);
    return true;
  });
}

export function encounterOfferAvailable(s: GameState, reg: ContentRegistry): boolean {
  const active = s.regionalEncounters?.active;
  const def = active && encounterById(active.id);
  return !!active && !!def && active.stage === 'offered' && active.nodeId === s.locationId
    && s.time - active.offeredAt < ENCOUNTER_RULES.offerMinutes && encounterEligible(s, reg, def)
    && regionalEncounterFreeTime(s, reg);
}

export function regionalEncounterCondition(s: GameState, reg: ContentRegistry | undefined,
  condition: { id: string; stage: 'offered' | 'choice'; optionId?: string }): boolean {
  if (!reg) return false;
  const active = s.regionalEncounters?.active;
  if (!active || active.id !== condition.id || active.nodeId !== s.locationId || active.stage !== condition.stage) return false;
  if (condition.stage === 'offered') return encounterOfferAvailable(s, reg);
  const option = encounterById(active.id)?.options.find(o => o.id === condition.optionId);
  return !condition.optionId || !!option && encounterOptionReady(s, reg, option);
}

/** 每一步都校验活动实例；奖励先清理待结算状态再发放，读档和重复命令不会多领。 */
export function handleRegionalEncounter(rt: EffectRuntime, request: RegionalEncounterRequest, dispatch: (effects: Effect[]) => void): void {
  const s = rt.store.getState();
  const active = s.regionalEncounters?.active;
  const def = encounterById(request.id);
  if (!active || !def || active.id !== def.id || active.nodeId !== s.locationId) return;
  if (request.action === 'open') {
    if (!encounterOfferAvailable(s, rt.reg)) return;
    rt.store.mutate(st => { st.regionalEncounters!.active!.stage = 'intro'; });
    dispatch([{ type: 'emitLog', key: encounterKey(def.id, 'intro'), clearBefore: true }]);
  } else if (request.action === 'ready') {
    if (active.stage === 'intro') rt.store.mutate(st => { st.regionalEncounters!.active!.stage = 'choice'; });
  } else if (request.action === 'resolve') {
    const option = def.options.find(o => o.id === request.optionId);
    if (active.stage !== 'choice' || !option || !encounterOptionReady(s, rt.reg, option)) return;
    rt.store.mutate(st => { Object.assign(st.regionalEncounters!.active!, { stage: 'result', optionId: option.id }); });
    dispatch([...(option.costs ?? []), ...(option.minutes ? [{ type: 'advanceTime' as const, minutes: option.minutes }] : []),
      { type: 'emitLog', key: encounterKey(def.id, `${option.id}.result`), clearBefore: true }]);
  } else if (request.action === 'finish') {
    const option = def.options.find(o => o.id === active.optionId);
    if (active.stage !== 'result' || !option) return;
    rt.store.mutate(st => {
      const record = st.regionalEncounters!.records[def.id];
      record.completedAt = st.time; record.optionId = option.id;
      delete st.regionalEncounters!.active;
      if (option.experience) awardExperience(st, option.experience);
    });
    dispatch(option.rewards ?? []);
  }
}

/** 仅由成功的移动或耗时日常行动调用。所有查询和读档都不抽取，也不推进主随机序列。 */
export function rollRegionalEncounter(s: GameState, reg: ContentRegistry): string | null {
  const active = s.regionalEncounters?.active;
  if (active && active.stage !== 'offered') return null;
  if (active && !encounterOfferAvailable(s, reg)) delete s.regionalEncounters!.active;
  if (!regionalEncounterFreeTime(s, reg) || s.regionalEncounters?.active) return null;
  if ((s.stats.hp ?? 100) < 35 || (s.stats.hunger ?? 100) < 20 || (s.stats.thirst ?? 100) < 20 || (s.stats.corruption ?? 0) >= 65) return null;
  const today = Math.floor(s.time / 1440);
  const saved = s.regionalEncounters;
  if (saved && (s.time - saved.lastCheckAt < ENCOUNTER_RULES.checkMinutes
    || (saved.day === today && saved.dailyCount >= ENCOUNTER_RULES.dailyLimit))) return null;
  const candidates = REGIONAL_ENCOUNTERS.filter(def => {
    const record = saved?.records[def.id];
    return saved?.areaDays[def.area] !== today && (record?.seen ?? 0) < (def.maxOccurrences ?? 1)
      && (!record || s.time - record.lastSeenAt >= (def.cooldownMinutes ?? 3 * 1440))
      && encounterEligible(s, reg, def);
  });
  if (!candidates.length) return null;
  const data: RegionalEncounterState = s.regionalEncounters ??= {
    rngState: (s.climate.seed ^ 0x3a6f91d7) >>> 0, lastCheckAt: s.time,
    day: today, dailyCount: 0, areaDays: {}, records: {},
  };
  if (data.day !== today) { data.day = today; data.dailyCount = 0; }
  data.lastCheckAt = s.time;
  const random = new RNG(data.rngState);
  const appeared = random.chance(ENCOUNTER_RULES.chance);
  const def = appeared ? random.pick(candidates) : undefined;
  data.rngState = random.getState();
  if (!def) return null;
  data.dailyCount++;
  data.areaDays[def.area] = today;
  data.records[def.id] = { ...data.records[def.id], seen: (data.records[def.id]?.seen ?? 0) + 1, lastSeenAt: s.time };
  data.active = { id: def.id, nodeId: s.locationId, offeredAt: s.time, stage: 'offered' };
  return def.id;
}

/** 同地点内阅读，保留地图位置；一旦接受就先完成或明确离开，再恢复原有行动。 */
export function withRegionalEncounter(node: EventNode, s: GameState): EventNode {
  const active = s.regionalEncounters?.active;
  const def = active && encounterById(active.id);
  if (!active || !def || active.nodeId !== node.id || active.stage === 'offered') return node;
  return { ...node, titleKey: encounterKey(def.id, 'title'), mapChoicesOnly: true,
    world: node.world && { ...node.world, locationKey: encounterKey(def.id, 'title'), exits: [] },
    choices: node.choices.filter(c => c.id.startsWith(encounterChoicePrefix(def.id)) && !c.id.endsWith('_open')) };
}
