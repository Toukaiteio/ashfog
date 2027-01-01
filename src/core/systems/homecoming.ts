import type { GameState } from '../types';
import { roadStoryObjective } from './roadStory';

/** 城际路程由有补给和护送的剧情选项结算，不能按校园的五分钟步行穿过。 */
const city = new Set(['oran_avenue', 'station_plaza', 'oran_station', 'book_street', 'clock_tower', 'guild_market', 'river_walk', 'inn_row']);
export const POPLAR_MAP_IDS = new Set(['home', 'west_lane', 'poplar_street', 'magic_academy', 'town_library', 'market_square', 'well_plaza', 'carriage_stop', 'poplar_station']);

export function homecomingMapAccess(s: GameState, mapNodeId: string): boolean {
  const f = s.player.flags;
  if (city.has(mapNodeId) || mapNodeId.startsWith('road_')) return f.homecoming_departed === true;
  if (POPLAR_MAP_IDS.has(mapNodeId)) return f.homecoming_arrived === true;
  if (mapNodeId === 'qinghe_station' || mapNodeId === 'qinghe_town') return f.qinghe_arrived === true;
  return false;
}

export function isIntercityMapHop(from: string, to: string): boolean {
  return (from === 'oran_station' && (to === 'poplar_station' || to === 'qinghe_station'))
    || (to === 'oran_station' && (from === 'poplar_station' || from === 'qinghe_station'));
}

export function protectedHomecomingSite(s: GameState): boolean {
  if (s.locationId === 'poplar_home' || s.locationId === 'poplar_library' || s.locationId === 'qinghe_town') return true;
  if (s.locationId === 'qinghe_station' && s.player.flags.roads_qinghe_lamps === true) return true;
  if (s.locationId === 'oran_station' && s.player.flags.homecoming_departed === true) return true;
  return s.player.flags.poplar_restored === true && s.locationId.startsWith('poplar_');
}

export function homecomingObjective(s: GameState) {
  const f = s.player.flags;
  if (!f.campus_restored) return;
  const step = (id: string, mapNodeId: string, title: string, description: string) => ({ id, mapNodeId, title, description });
  if (!f.homecoming_planned) return step('home_plan', 'south_gate', '校门外的雾', '去南门打听返乡道路，看看能不能给家里捎个消息。');
  if (!f.homecoming_departed) return step('home_depart', 'south_gate', '准备返乡', '返乡队清晨六点到上午十点出发。诺亚清醒时会在南门与你碰面。');
  if (!f.homecoming_arrived) return step('home_road', 'oran_station', '回白杨镇', '去奥兰站的临时落脚处，随返乡队沿检修路出城。');
  if (!f.family_reunited) return step('home_family', 'home', '回家看看', '先回镇西的家，确认父母是否平安。');
  if (!f.poplar_register_read) return step('town_register', 'town_library', '镇上的避难处', '去小图书馆找瑟玛老师，看看停魔前的值班记录。');
  if (!f.poplar_fault_traced) return step('town_trace', 'well_plaza', '老井旁的接头', '先切断老井旁的供魔，再检查黑雾聚集的接头。');
  if (!f.poplar_shelter_ready) return step('town_lamps', 'market_square', '给避难处留盏灯', '在集市准备独立供魔的备用灯，再处理主线路。');
  if (!f.poplar_branch_isolated) return step('town_isolate', 'well_plaza', '隔开镇外故障', '备用灯准备好后，回老井旁断开通往镇外的线路。');
  if (!f.poplar_restored) return step('town_restore', 'magic_academy', '让镇上的灯亮起来', '去镇魔法学院，逐条接回镇内线路。');
  const road = roadStoryObjective(s);
  if (road) return road;
  if (f.noah_homeward && !f.noah_reunited) return step('visit_noah', s.locationId.startsWith('qinghe_') ? 'qinghe_town' : s.locationId.startsWith('poplar_') ? 'poplar_station' : 'oran_station', '去青河镇找诺亚', '可以到青河镇河边街，照着地址去找诺亚。跨镇仍需清晨在车站随队出发。');
  return step('town_order', s.locationId.startsWith('poplar_') ? 'market_square' : s.locationId.startsWith('qinghe_') ? 'qinghe_town' : 'lecture_hall', '护送队已恢复，生活继续', '这一段主线已经完成。可以继续上课、学习、探望家人和朋友，或参加节日；镇外仍有尚未查清的黑雾。');
}
