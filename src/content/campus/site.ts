import type { EventChoice, EventNode, NodeExit, NodeInfoTag } from '../../core/types';
import { UNIFIED_WORLD_EDGES, UNIFIED_WORLD_NODES } from '../exploreMaps/maps/unifiedWorld';
import { has } from './actions';

const titles: Record<string, string> = {
  dorm_hall: 'explore.map.dorm_hall',
  dorm_hub: 'explore.map.dorm_room',
  dorm_outskirts: 'explore.node.dorm_outskirts.title',
  campus_shop: 'explore.map.campus_shop',
  teaching_corridor: 'explore.map.teaching_corridor',
};

function title(mapId: string): string {
  if (titles[mapId]) return titles[mapId];
  const point = UNIFIED_WORLD_NODES.find((n) => n.id === mapId);
  return point?.nodeId.startsWith('region_') || mapId === 'drain_stone_room'
    ? `expansion.map.${mapId}` : `sites.map.${mapId}`;
}

/** 只接入已落地的相邻地点。与地图共用天台钥匙和流亡路线限制。 */
function adjacentExits(mapId: string): NodeExit[] {
  const exits: NodeExit[] = [];
  for (const edge of UNIFIED_WORLD_EDGES) {
    const other = edge.from === mapId ? edge.to : edge.to === mapId ? edge.from : undefined;
    if (!other || other === 'dorm_304') continue;
    const point = UNIFIED_WORLD_NODES.find((n) => n.id === other);
    if (!point || point.group === 'town' || point.group === 'transit') continue;
    exits.push({
      labelKey: title(other), targetNodeId: point.nodeId, statusKey: 'world.exitStatus.open',
      condition: point.requiresFlag ? has(point.requiresFlag)
        : point.requiredItemId ? { hasItem: point.requiredItemId } : undefined,
    });
  }
  return exits;
}

interface SiteOptions {
  choices: EventChoice[];
  /** 先匹配组合状态；命中时替换首次到达的正文，而不是继续堆叠。 */
  revisits: (string | string[])[];
  seenFlag?: string;
  env?: NodeInfoTag[];
}

export function campusSite(id: string, options: SiteOptions): EventNode {
  const point = UNIFIED_WORLD_NODES.find((n) => n.nodeId === id);
  if (!point) throw new Error(`Unknown campus site: ${id}`);
  const mapNodeId = point.id;
  const titleKey = title(mapNodeId);
  const body = id === 'dorm_outskirts' ? 'explore.node.dorm_outskirts.p1'
    : titleKey.startsWith('sites.') ? `ai_sites.node.${mapNodeId}` : `expansion.node.${mapNodeId}.p1`;
  return {
    id, titleKey, mapNodeId, mapRegion: 'oran_campus', phase: 'world', bodyLogStyle: 'narrative',
    onEnterEffects: [
      { type: 'updateRegionIntel', regionId: point.regionId ?? mapNodeId, intelLevel: 'visited' },
      ...(options.seenFlag ? [{ type: 'setFlag' as const, key: options.seenFlag, value: true }] : []),
    ],
    world: {
      locationKey: titleKey, env: options.env ?? [], intel: [],
      objectives: ['world.obj.main_survive_campus'], exits: adjacentExits(mapNodeId),
    },
    textKeys: [body],
    textVariants: options.revisits.map((flag) => ({
      condition: Array.isArray(flag) ? { all: flag.map(has) } : has(flag),
      textKeys: [`ai_sites.revisit.${Array.isArray(flag) ? flag.join('_') : flag}`],
    })),
    choices: options.choices,
  };
}
