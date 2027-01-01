import type { GameState } from '../types';
import { RNG } from '../RNG';
import { roadSite } from './roadConfig';
import type { RoadState } from './roadTypes';

export function ensureRoadState(s: GameState): RoadState {
  return s.roads ??= { sequence: 0, hazardMinutes: 0, rngState: (s.rngState ^ 0x51b3d427) >>> 0,
    mode: 'fast', stopAtDiscoveries: true, sites: {} };
}

export function roadSheltered(s: GameState, id: string): boolean {
  const site = roadSite(id);
  if (!site) return false;
  if (id === 'road_workshop_core') return s.player.flags.road_workshop_isolated === true;
  return !!site.shelterFlag && s.player.flags[site.shelterFlag] === true;
}

/** 魔力决定当地可供养的魔物种类；灯网与清理决定其是否仍能活动。 */
export function roadThreat(s: GameState, id: string): number {
  const site = roadSite(id);
  if (!site || roadSheltered(s, id)) return 0;
  if (id === 'road_workshop_core' && s.player.flags.road_workshop_guard_defeated) return 0;
  if (id === 'road_workshop_yard' && s.player.flags.road_workshop_isolated) return 0;
  if ((s.roads?.sites[id]?.clearedUntil ?? 0) > s.time) return 0;
  const night = ((s.time % 1440) + 1440) % 1440;
  return (site.magic === 3 ? 1.6 : site.magic === 2 ? 1 : 0.6) * (night >= 1140 || night < 360 ? 1.3 : 1);
}

export function roadEnemy(_s: GameState, id: string): string {
  const site = roadSite(id);
  return site?.guardian ?? (site?.magic === 3 ? 'fog_spore_spitter' : site?.magic === 2 ? 'fog_hollow_hound' : 'fog_cable_mite');
}

/** 每累计10危险分钟抽取一次；跨节点和分次点击都保留余量。读取地图不掷骰。 */
export function checkRoadHazard(s: GameState, id: string, minutes: number, escorted: boolean): string | null {
  if (escorted || !roadSite(id) || s.phase !== 'world' || !s.player.flags.prologue_completed) return null;
  const pressure = roadThreat(s, id);
  if (pressure <= 0) return null;
  const data = ensureRoadState(s);
  data.hazardMinutes += minutes * pressure;
  const rng = new RNG(data.rngState);
  let enemy: string | null = null;
  while (data.hazardMinutes >= 10) {
    data.hazardMinutes -= 10;
    if (rng.next() < 0.3) enemy ??= roadEnemy(s, id);
  }
  data.rngState = rng.getState();
  return enemy;
}

export function roadRecord(s: GameState, id: string) {
  return ensureRoadState(s).sites[id] ??= { discovered: false, clearedUntil: 0, searched: false };
}
