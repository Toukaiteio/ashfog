import type { WorldMapDefinition } from '../../../core/systems/worldMapTypes';

export const POPLAR_TOWN_MAP: WorldMapDefinition = {
  id: 'poplar_town',
  width: 780,
  height: 310,
  nodes: [
    { id: 'home', nodeId: 'prologue_departure', label: '家', group: 'town', x: 108, y: 158, labelPos: 'top' },
    { id: 'town_lane', nodeId: 'poplar_town_lane', label: '镇口青石巷', group: 'town', x: 242, y: 158, labelPos: 'bottom' },
    { id: 'magic_academy', nodeId: 'poplar_academy', label: '镇魔法学院', group: 'town', x: 242, y: 66, labelPos: 'top' },
    { id: 'town_library', nodeId: 'poplar_library', label: '小图书馆', group: 'town', x: 392, y: 58, labelPos: 'right' },
    { id: 'market_square', nodeId: 'poplar_market', label: '集市广场', group: 'town', x: 368, y: 238, labelPos: 'bottom' },
    { id: 'bakery', nodeId: 'poplar_bakery', label: '面包铺', group: 'town', x: 224, y: 256, labelPos: 'left' },
    { id: 'herb_stall', nodeId: 'poplar_herb_stall', label: '草药铺', group: 'town', x: 512, y: 246, labelPos: 'right' },
    { id: 'carriage_stop', nodeId: 'poplar_carriage_stop', label: '马车站', group: 'town', x: 452, y: 158, labelPos: 'top' },
    { id: 'poplar_station', nodeId: 'prologue_station', label: '白杨镇车站', group: 'town', x: 632, y: 158, labelPos: 'bottom' },
  ],
  edges: [
    { from: 'home', to: 'town_lane', tier: 'primary' },
    { from: 'town_lane', to: 'magic_academy', tier: 'primary' },
    { from: 'magic_academy', to: 'town_library', tier: 'secondary' },
    { from: 'town_lane', to: 'market_square', tier: 'primary' },
    { from: 'market_square', to: 'bakery', tier: 'secondary' },
    { from: 'market_square', to: 'herb_stall', tier: 'secondary' },
    { from: 'town_lane', to: 'carriage_stop', tier: 'primary' },
    { from: 'market_square', to: 'carriage_stop', tier: 'secondary' },
    { from: 'carriage_stop', to: 'poplar_station', tier: 'primary' },
  ],
};
