import type { ContentRegistry } from './Registry';
import type { GameState } from './types';
import { isInLampShelterLocation } from './buffs';
import { getCorruptionGrowthMultiplier } from './equipment';
import { getTideInfo, isOutdoorNode } from './exploration/tide';
import { protectedSite } from './systems/campus';
import { roadSite } from './systems/roadConfig';
import { roadSheltered } from './systems/roadRules';

export { isOutdoorNode as isOutdoorLocation } from './exploration/tide';

export function hasLampShelterAt(state: GameState, locationId = state.locationId): boolean {
  if (roadSite(locationId)) return roadSheltered(state, locationId);
  const local = locationId === state.locationId ? state : { ...state, locationId };
  if (locationId === 'exile_drain_room') return Boolean(state.player.flags.exile_anchor_lit);
  return protectedSite(local) || (isInLampShelterLocation(locationId) && state.dormLampFuelHours > 0);
}

export function fogEnvironment(state: GameState, locationId = state.locationId) {
  const active = state.phase === 'world' && state.player.flags.prologue_completed === true;
  const sheltered = hasLampShelterAt(state, locationId);
  const outdoor = isOutdoorNode(locationId);
  const dense = (roadSite(locationId)?.magic ?? 0) >= 2 || ['central_plaza', 'magic_tower', 'teaching_corridor', 'region_back_lot', 'poplar_well'].includes(locationId);
  const inDorm = isInLampShelterLocation(locationId) || locationId === 'dorm_304';
  const baseRate = !active || sheltered ? 0 : inDorm ? 4 : dense ? 16 : outdoor ? 8 : 6;
  return {
    active, sheltered, outdoor, baseRate,
    label: !active ? '尚未发生灾变' : sheltered ? '灯光庇护' : dense ? '浓雾' : inDorm ? '薄雾渗入' : '灰雾',
  };
}

/** 已包含昼夜与装备防护；结算时不再重复乘倍率。 */
export function exposurePerHour(reg: ContentRegistry, state: GameState, locationId = state.locationId, time = state.time): number {
  const env = fogEnvironment(state, locationId);
  const tide = env.outdoor ? getTideInfo(time).fogMultiplier : 1;
  return env.baseRate * tide * getCorruptionGrowthMultiplier(reg, state);
}

/** 护送队的沿途防护降低基础暴露，仍受昼夜与个人装备影响。 */
export function escortedExposurePerHour(reg: ContentRegistry, state: GameState, time = state.time): number {
  if (!fogEnvironment(state).active) return 0;
  return 2 * getTideInfo(time).fogMultiplier * getCorruptionGrowthMultiplier(reg, state);
}

/** 行走时按较危险的一侧结算；刚走出灯下不再获得出发地的整段恢复。 */
export function routeExposureLocation(state: GameState, from: string, to: string): string {
  return fogEnvironment(state, to).baseRate >= fogEnvironment(state, from).baseRate ? to : from;
}
