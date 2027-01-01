import type { WorldMapDefinition, WorldMapRegionId, WorldMapTextCue } from '../../core/systems/worldMapTypes';
import { ORAN_CAMPUS_MAP } from './maps/oranCampus';
import { POPLAR_TOWN_MAP } from './maps/poplarTown';
import { UNIFIED_WORLD_EDGES, UNIFIED_WORLD_HEIGHT, UNIFIED_WORLD_NODES, UNIFIED_WORLD_WIDTH, WORLD_FOCUS_BOXES } from './maps/unifiedWorld';

export const WORLD_MAPS: Record<WorldMapRegionId, WorldMapDefinition> = {
  poplar_town: POPLAR_TOWN_MAP,
  oran_campus: ORAN_CAMPUS_MAP,
};

/** 按可见的正文词句定位，入队、段落占位和历史恢复都不抢先播放。 */
export const STORY_MAP_TEXT_CUES = new Map<string, WorldMapTextCue>([
  ['prologue.node.prologue_dorm_chat.log_town_2', { afterText: '青河镇', nodeId: 'qinghe_town', duration: 2800 }],
  ['prologue.node.prologue_plaza_incident.p1', { afterText: '魔力塔', nodeId: 'magic_tower' }],
  ['ai_ailin.account.lamp', {
    afterText: '魔石灯', nodeId: 'teaching_corridor',
    landmark: { nodeId: 'teaching_corridor', labelKey: 'ai_ailin.lamp_location', dx: -90, dy: -164 },
  }],
  ['ai_campus.lamp_mark', { afterText: '大阶梯教室', nodeId: 'lecture_hall' }],
  ['ai_campus.roof_angle', { afterText: '操场看台', nodeId: 'bleachers' }],
  ['ai_campus.stand_compare', { afterText: '中央广场', nodeId: 'central_plaza' }],
  ['ai_homecoming.plan_4', { afterText: '图书馆', nodeId: 'town_library' }],
  ['ai_homecoming.family_8', { afterText: '老井', nodeId: 'well_plaza' }],
  ['ai_main.start_4', { afterText: '青河镇', nodeId: 'qinghe_town' }],
  ['ai_main.deliver_4', { afterText: '霍尔老师', nodeId: 'magic_tower' }],
  ['ai_main.tower_4', { afterText: '教室', nodeId: 'lecture_hall' }],
  ['ai_main.trial_4', { afterText: '白杨镇', nodeId: 'poplar_station' }],
]);

export const WORLD_MAP_NODES = UNIFIED_WORLD_NODES;
export const WORLD_MAP_EDGES = UNIFIED_WORLD_EDGES;
export {
  ORAN_CAMPUS_MAP,
  POPLAR_TOWN_MAP,
  UNIFIED_WORLD_EDGES,
  UNIFIED_WORLD_HEIGHT,
  UNIFIED_WORLD_NODES,
  UNIFIED_WORLD_WIDTH,
  WORLD_FOCUS_BOXES,
};
