import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_shed_yard',
  titleKey: 'expansion.map.shed_yard',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'expansion.map.shed_yard',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.shed_yard.p1'],
  choices: [
  ],
};

export default node;
