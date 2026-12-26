import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_corridor_dorm',
  titleKey: 'expansion.map.corridor_dorm',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  onEnterEffects: [{ type: 'updateRegionIntel', regionId: 'corridor_dorm', intelLevel: 'visited' }],
  world: {
    locationKey: 'expansion.map.corridor_dorm',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.corridor_dorm.p1'],
  choices: [
  ],
};

export default node;
