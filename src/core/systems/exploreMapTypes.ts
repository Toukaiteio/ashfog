export type ExploreMapNodeStatus = 'visited' | 'current' | 'available' | 'unknown' | 'landmark_ref' | 'exit_ref';
export type ExploreMapNodeKind = 'event' | 'encounter' | 'anomaly' | 'landmark' | 'unknown' | 'ambient' | 'passage';
export type LabelPlacement = 'top' | 'bottom' | 'left' | 'right';
export type LayoutArchetype = 'corridor' | 'rooms' | 'outdoor_loop' | 'terrace' | 'basement' | 'aisle';

export interface ExploreMapNodeView {
  cardId: string;
  slotIndex: number;
  x: number;
  y: number;
  col: number;
  row: number;
  status: ExploreMapNodeStatus;
  label: string;
  kind: ExploreMapNodeKind;
  labelPos: LabelPlacement;
  reachable: boolean;
  interactive: boolean;
  isCurrent: boolean;
}

export interface ExploreMapEdgeView {
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
  traversed: boolean;
  tier: 'primary' | 'secondary' | 'ambient';
  style: 'straight' | 'elbow' | 'diag';
}

export interface ExploreMapGraph {
  nodes: ExploreMapNodeView[];
  edges: ExploreMapEdgeView[];
  blueprintSvg: string;
  lamps: ReadonlyArray<{ x: number; y: number; r: number }>;
  cols: number;
  rows: number;
  visitedCount: number;
  totalCount: number;
  unknownCount: number;
}

export interface MapSlotDef {
  col: number;
  row: number;
  x: number;
  y: number;
  labelPos: LabelPlacement;
}

export interface AmbientSlotDef {
  x: number;
  y: number;
  labelPos: LabelPlacement;
  kind: 'ambient' | 'passage';
}

export interface MapEdgeDef {
  from: number;
  to: number;
  style: 'straight' | 'elbow' | 'diag';
  tier?: 'primary' | 'secondary';
}

export interface MapNodeRef {
  kind: 'slot' | 'ambient';
  index: number;
}

export interface AmbientEdgeDef {
  from: MapNodeRef;
  to: MapNodeRef;
  style: 'straight' | 'elbow' | 'diag';
  tier: 'primary' | 'secondary' | 'ambient';
  dashed?: boolean;
}

export interface MapLayoutProfile {
  slots: readonly MapSlotDef[];
  edges: readonly MapEdgeDef[];
  ambientSlots: readonly AmbientSlotDef[];
  ambientEdges: readonly AmbientEdgeDef[];
  lamps: ReadonlyArray<{ x: number; y: number; r: number }>;
  blueprintSvg: string;
}

export interface RegionMapConfig {
  layout: LayoutArchetype;
  ambientLabels: readonly string[];
}
