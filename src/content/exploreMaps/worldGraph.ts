import type { WorldMapDefinition, WorldMapLandmark, WorldMapRegionId } from '../../core/systems/worldMapTypes';
import { ORAN_CAMPUS_MAP } from './maps/oranCampus';
import { POPLAR_TOWN_MAP } from './maps/poplarTown';
import { UNIFIED_WORLD_EDGES, UNIFIED_WORLD_HEIGHT, UNIFIED_WORLD_NODES, UNIFIED_WORLD_WIDTH, WORLD_FOCUS_BOXES } from './maps/unifiedWorld';

export const WORLD_MAPS: Record<WorldMapRegionId, WorldMapDefinition> = {
  poplar_town: POPLAR_TOWN_MAP,
  oran_campus: ORAN_CAMPUS_MAP,
};

/** 按正文实际开始播放的段落定位，跳过或恢复历史时不重放镜头。 */
export const STORY_MAP_LANDMARKS = new Map<string, WorldMapLandmark>([
  ['ai_ailin.account.lamp', { nodeId: 'teaching_corridor', labelKey: 'ai_ailin.lamp_location', dx: -90, dy: -164 }],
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
