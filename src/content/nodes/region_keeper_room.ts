import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_keeper_room',
  titleKey: 'expansion.map.keeper_room',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  onEnterEffects: [{ type: 'updateRegionIntel', regionId: 'keeper_room', intelLevel: 'visited' }],
  world: {
    locationKey: 'expansion.map.keeper_room',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.keeper_room.p1'],
  choices: [
  ],
};

export default node;
