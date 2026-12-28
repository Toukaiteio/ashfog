import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_bleachers',
  titleKey: 'expansion.map.bleachers',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'expansion.map.bleachers',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.teaching_corridor', targetNodeId: 'teaching_corridor', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.back_lot', targetNodeId: 'region_back_lot', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.bleachers.p1'],
  choices: [
  ],
};

export default node;
