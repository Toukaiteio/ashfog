export type LabelPlacement = 'top' | 'bottom' | 'left' | 'right';

export type WorldMapRegionId = 'poplar_town' | 'oran_campus';
export type WorldMapEffect = 'none' | 'eruption' | 'ashfog';
export type WorldMapNodeGroup = 'town' | 'transit' | 'dorm' | 'campus' | 'exile';
export type WorldMapNodeStatus = 'current' | 'reachable' | 'visited' | 'locked' | 'unexplored' | 'story';
export type WorldMapAction = 'none' | 'travel' | 'pathfind' | 'choice' | 'survey';

/** 以已有地点为参照的临时标注，不参与寻路或探索记录。 */
export interface WorldMapLandmark {
  nodeId: string;
  labelKey: string;
  dx: number;
  dy: number;
}

/** 正文实际显示到指定词句时才定位；真实地点保留揭雾，不改变探索度、通行或剧情。 */
export interface WorldMapTextCue {
  afterText: string;
  nodeId: string;
  duration?: number;
  landmark?: WorldMapLandmark;
}

export interface WorldMapViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorldMapNodeDef {
  id: string;
  nodeId: string;
  regionId?: string;
  label: string;
  group: WorldMapNodeGroup;
  x: number;
  y: number;
  labelPos: LabelPlacement;
  requiresFlag?: string;
  requiredItemId?: string;
}

export interface WorldMapEdgeDef {
  /** 明确的游戏内路程时间，拆分道路时可保持总量。 */
  minutes?: number;
  from: string;
  to: string;
  tier: 'primary' | 'secondary' | 'secret';
  style?: 'straight' | 'elbow';
}

export interface WorldMapDefinition {
  id: WorldMapRegionId;
  nodes: readonly WorldMapNodeDef[];
  edges: readonly WorldMapEdgeDef[];
  width: number;
  height: number;
}

export interface WorldMapNodeView {
  id: string;
  nodeId: string;
  regionId?: string;
  label: string;
  group: WorldMapNodeGroup;
  x: number;
  y: number;
  labelPos: LabelPlacement;
  status: WorldMapNodeStatus;
  action: WorldMapAction;
  choice?: { id: string; label: string; minutes: number };
  objective?: string;
  /** 已建立关系且当前位于此处的角色；仅为位置提示，不改变探索与通行。 */
  partners: { npcId: string; name: string }[];
  safe: boolean;
  exploration: number | null;
  lockReason: string | null;
  pathIds: string[];
  travelMinutes: number;
  isCurrent: boolean;
  visited: boolean;
  revealed: boolean;
  reachable: boolean;
}

export interface WorldMapEdgeView {
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tier: 'primary' | 'secondary' | 'secret';
  style: 'straight' | 'elbow';
  active: boolean;
  dashed: boolean;
  safe: boolean;
  /** 广场到楼外的直连线与塔同轴，弯向塔南侧，不增加路段。 */
  bendY?: number;
}

export interface WorldMapGraph {
  mapId: WorldMapRegionId;
  effect: WorldMapEffect;
  campusRestored: boolean;
  width: number;
  height: number;
  focusBox: WorldMapViewBox;
  nodes: WorldMapNodeView[];
  edges: WorldMapEdgeView[];
}
