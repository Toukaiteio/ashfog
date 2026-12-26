import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'teaching_corridor',
  titleKey: 'explore.map.teaching_corridor',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'explore.map.teaching_corridor',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.campus_shop', targetNodeId: 'campus_shop', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.clinic_wing', targetNodeId: 'region_clinic_wing', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.bleachers', targetNodeId: 'region_bleachers', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.teaching_corridor.p1'],
  choices: [
  ],
};

export default node;
