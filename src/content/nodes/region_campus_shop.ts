import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'campus_shop',
  titleKey: 'explore.map.campus_shop',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'explore.map.campus_shop',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.shed_yard', targetNodeId: 'region_shed_yard', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.campus_shop.p1'],
  choices: [
  ],
};

export default node;
