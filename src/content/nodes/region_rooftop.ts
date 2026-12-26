import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_rooftop',
  titleKey: 'expansion.map.rooftop',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  onEnterEffects: [{ type: 'updateRegionIntel', regionId: 'rooftop', intelLevel: 'visited' }],
  world: {
    locationKey: 'expansion.map.rooftop',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.rooftop.p1'],
  choices: [
  ],
};

export default node;
