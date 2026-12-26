import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_boiler_room',
  titleKey: 'expansion.map.boiler_room',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  onEnterEffects: [{ type: 'updateRegionIntel', regionId: 'boiler_room', intelLevel: 'visited' }],
  world: {
    locationKey: 'expansion.map.boiler_room',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.boiler_room.p1'],
  choices: [
  ],
};

export default node;
